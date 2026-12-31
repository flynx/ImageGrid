// Run with playwright-core on NODE_PATH against an extracted desktop ZIP.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {setTimeout: delay} = require('node:timers/promises')
const {_electron} = require('playwright-core')

// Drive the preload through the test driver's main-process handle. No
// automation interface or privileged globals are installed in the page.
function isolatedViewer(win){
	const evaluate = (fn,arg) => win.evaluate((w,code) =>
		w.webContents.executeJavaScriptInIsolatedWorld(999,[{code}]),
		'('+fn.toString()+')('+JSON.stringify(arg)+')')
	return {evaluate, async focus(){
		await win.evaluate(w => w.focus())
		if(process.platform === 'darwin'){
			await this.waitForFunction(() => document.appWindowFocused === true,null,{timeout:3500}) }
	}, async waitForFunction(fn,arg,{timeout=15000}={}){
		const until = Date.now()+timeout
		while(!await evaluate(fn,arg)){
			if(Date.now() > until){ throw Error('Timed out waiting for '+fn) }
			await delay(40) } }}
}

async function test(){
	assert.ok(process.argv[2], 'Pass the directory containing the unpacked application')
	const cwd = path.resolve(process.argv[2])
	const executablePath = path.join(cwd, {
		darwin: 'ImageGrid.Viewer.app/Contents/MacOS/ImageGrid.Viewer',
		win32: 'ig.exe',
		linux: 'ig',
	}[process.platform])
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'imagegrid-'))
	const profile = path.join(home, 'profile')
	fs.mkdirSync(profile)
	const env = {...process.env, HOME: home, CFFIXED_USER_HOME: home,
		USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
		XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, XDG_DATA_HOME: home}
	delete env.NODE_PATH
	delete env.NODE_OPTIONS
	const args = ['--user-data-dir=' + profile]
	if(process.platform == 'linux' && process.env.CI){
		args.push('--no-sandbox', '--disable-gpu') }

	let app
	const timeout = setTimeout(() => {
		console.error('Timed out testing the desktop package')
		app?.process().kill('SIGKILL')
		process.exit(1) }, 90000 + (Number(process.env.IG_SOAK_SECONDS) || 0)*1000)
	try {
		require('./check-archive.cjs')(executablePath,args,home,env)
		app = await _electron.launch({cwd, executablePath, args, env, timeout: 30000})
		assert.ok(await app.evaluate(({app}) => app.isPackaged))
		const userData = await app.evaluate(({app}) => app.getPath('userData'))
		assert.equal(fs.realpathSync(userData), fs.realpathSync(profile))
		let page
		for(let i = 0; i < 300 && !page; i++){
			page = app.windows().find(p => p.url().endsWith('/desktop.html'))
			if(!page){ await delay(50) } }
		assert.ok(page, 'The main window never opened')
		assert.deepEqual(await page.evaluate(() => [typeof require, typeof process,
			typeof requirejs, typeof ig, typeof nodeRequire]),Array(5).fill('undefined'))
		const viewer = isolatedViewer(await app.browserWindow(page))
		await viewer.waitForFunction(() => window.ig && ig.isReady() && ig.ribbons && ig.data)
		assert.ok(await viewer.evaluate(() => {
			const graph = requirejs('lib/components/ig-image-graph').createGraph()
			graph.mode = 'R'
			return graph.mode === 'R' && !!graph.shadowRoot.querySelector('canvas.graph')
		}))
		console.log('Verified isolated viewer and metadata graph')
		// Check image transforms in the actual packaged stylesheet. A solid
		// color photo and dimensions alone cannot reveal an inverted axis.
		const matrices = await viewer.evaluate(() => {
			const image = document.createElement('div')
			image.className = 'image'
			image.style.transition = 'none'
			document.body.append(image)
			try {
				return [[0,'horizontal'], [0,'vertical'], [90,'horizontal'], [90,'vertical']]
					.map(([angle, flip]) => {
						image.setAttribute('orientation', angle)
						image.setAttribute('flipped', flip)
						const m = new DOMMatrix(getComputedStyle(image).transform)
						return [m.a, m.b, m.c, m.d].map(n => Math.round(n) || 0) })
			} finally {
				image.remove() } })
		assert.deepEqual(matrices, [[-1,0,0,1], [1,0,0,-1], [0,-1,-1,0], [0,1,1,0]])
		// Intercept only the native confirmation dialog in this test process.
		// Cancel must leave the unsaved session running and able to save.
		await app.evaluate(({dialog}) => {
			globalThis.discardPrompts = 0
			dialog.showMessageBoxSync = (win, options) => {
				if(options.buttons?.[1] !== 'Discard changes'){
					throw new Error(options.message) }
				globalThis.discardPrompts++
				return 0 } })
		const result = await viewer.evaluate(async home => {
			// Generate and decode all images with the packaged native module.
			const sharp = requirejs('sharp')
			const fs = requirejs('fs')
			const path = requirejs('path')
			const dir = path.join(home, 'Test photos')
			const out = path.join(home, 'Export')
			fs.mkdirSync(dir)
			for(const color of ['red', 'green', 'blue']){
				await sharp({create: {width: 320, height: 240, channels: 3, background: color}})
					.jpeg().toFile(path.join(dir, color + '.jpg')) }
			// Keep the initial EXIF reads in flight until the first keyboard
			// save is on disk. A fast local disk used to hide this race.
			const read = sharp.prototype.metadata
			const gate = Promise.withResolvers()
			let reads = 0
			sharp.prototype.metadata = async function(...args){
				reads++
				await gate.promise
				return read.apply(this, args) }
			window.finishExif = async () => {
				sharp.prototype.metadata = read
				gate.resolve()
				await Promise.all(await ig.cacheMetadata('all'))
				delete window.finishExif
				return reads }
			await ig.loadImages(dir)
			if(!ig.confirmClose()){
				throw new Error('Unedited folders should close without prompting') }
			ig.saveCollection('New picks', 'current')
			ig.clearJournal()
			if(ig.confirmClose() || !ig.collections['New picks']){
				throw new Error('Cancel did not protect the fresh collection') }
			const selected = ig.data.order[1]
			ig.focusImage(selected)
			ig.clearJournal()
			return {dir, out, selected}
		}, home)
		await viewer.focus()
		const shortcuts = [['Shift+ArrowUp', 2], ['u', 1], ['Shift+U', 2]]
		const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
		shortcuts.push([modifier + '+z', 1], [modifier + '+Shift+Z', 2])
		for(const [key, count] of shortcuts){
			await page.keyboard.press(key)
			await viewer.waitForFunction(([count, gid]) =>
				ig.data.ribbon_order.length === count
				&& (count === 1 || ig.data.getImages('first')[0] === gid),
				[count, result.selected], {timeout: 5000})
			console.log('Verified', key) }
		await viewer.evaluate(selected => {
			ig.data.tag('pick', selected)
			ig.close()
		}, result.selected)
		for(let i = 0; i < 50 && await app.evaluate(() => globalThis.discardPrompts) < 2; i++){
			await delay(50) }
		assert.equal(await app.evaluate(() => globalThis.discardPrompts), 2)
		assert.ok(await viewer.evaluate(() => ig.isReady() && !!ig.changes),
			'Cancel lost the unsaved session')
		await page.keyboard.press(modifier + '+s')
		await viewer.waitForFunction(() => ig.changes === false && ig.location.from && !ig.modal,
			null, {timeout: 10000})
		assert.ok(await viewer.evaluate(() => window.finishExif()) > 0)
		assert.equal(await viewer.evaluate(() => ig.changes), false,
			'Background EXIF reads dirtied the completed keyboard save')
		console.log('Saved via', modifier + '+s', 'with late EXIF reads')
		const reopened = await viewer.evaluate(async ({dir, out, selected}) => {
			const fs = requirejs('fs')
			const sharp = requirejs('sharp')
			const path = requirejs('path')
			ig.data.untag('pick', selected)
			await ig.loadIndex(dir)
			if(!ig.collections?.['New picks']){
				throw new Error('Saved collection missing after reopening the archive') }
			await ig.exportImages({path: out, 'export-mode': 'resize', 'preview-size': 160})
			const files = fs.readdirSync(out, {recursive: true}).filter(f => f.endsWith('.jpg'))
			const sizes = await Promise.all(files.map(async file => {
				const {width, height} = await sharp(path.join(out, file)).metadata()
				return [width, height] }))
			return [ig.data.order.length, ig.data.ribbon_order.length,
				ig.data.getImages('first')[0] == selected,
				ig.data.getTags(selected).includes('pick'), sizes]
		}, result)
		assert.deepEqual(reopened, [3, 2, true, true, [[160, 120], [160, 120], [160, 120]]])
		// Exercise the real system clipboard on disposable hosted runners only.
		// A local smoke run must leave the photographer's clipboard untouched.
		if(process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted'){
			await viewer.focus()
			const expected = await viewer.evaluate(async () => {
				const path = requirejs('path')
				ig.images[ig.current].orientation = 90
				const original = ig.images.getBestPreview(ig.current, undefined, true).url
				await ig.copy()
				return path.normalize(original) })
			const copied = await app.evaluate(async ({clipboard, nativeImage}) => {
				const items = await clipboard.read()
				const picture = items.find(item => item.types.includes('image/png'))
				if(!picture){
					throw new Error('No PNG on system clipboard: ' + items.map(item => item.types)) }
				const blob = await picture.getType('image/png')
				const image = nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer()))
				return [await clipboard.readText(), image.getSize()] })
			assert.deepEqual(copied, [expected, {width:240, height:320}])
			console.log('Copied the rotated photo and its path') }
		// A DOM focus event cannot activate a background native window.
		await viewer.focus()
		// Exercise the window handlers synchronously. A manual pause must
		// survive a focus change, even after an automatic pause and resume.
		const playback = await viewer.evaluate(() => {
			const active = document.appWindowFocused !== false
			ig.toggleSlideshow('on')
			function dispatch(name){
				window.dispatchEvent(new Event(name))
				return ig.toggleSlideshowTimer('?') }
			try {
				const states = [dispatch('blur'), dispatch('focus')]
				ig.toggleSlideshowTimer('paused')
				return {active, states:[...states, dispatch('blur'), dispatch('focus')]}
			} finally {
				ig.toggleSlideshow('off') } })
		// Headless runners without a window manager may never activate.
		assert.deepEqual(playback.states, ['paused', playback.active ? 'running' : 'paused',
			'paused', 'paused'])
		await checkClientReview(app, viewer, result.dir)
		await checkDroppedFiles(page, viewer, home, result.dir)
		await checkFreshEdits(viewer, home)
		await checkCropUndo(page, viewer)
		if(Number(process.env.IG_SOAK_SECONDS)>0){
			await soak(page, viewer, home, result.dir, Number(process.env.IG_SOAK_SECONDS)) }
		await checkHelpLinks(page, viewer)
		console.log('Desktop package verified on', process.platform, process.arch)
	} finally {
		// Do not strand a failed test behind the intercepted cancel response.
		await app?.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 1 }).catch(() => {})
		await app?.close()
		clearTimeout(timeout)
		fs.rmSync(home, {recursive: true, force: true, maxRetries: 5}) }
}

// Follow the links as a user would. Opening each dialog directly in the
// preload would miss broken inline handlers on the isolated desktop page.
async function checkHelpLinks(page, viewer){
	await viewer.evaluate(() => { ig.showDoc(['shiftImageUp']) })
	const help = page.locator('.help-dialog')
	await help.locator('.doc a').filter({hasText:/^edit$/}).click({timeout:5000})
	await help.locator('.feature a').filter({hasText:/^shiftImageUp$/}).first().click({timeout:5000})
	await help.locator('.doc a').filter({hasText:'code...'}).last().click({timeout:5000})
	const code = help.locator('.action:not(.doc) pre')
	await code.waitFor({state:'visible', timeout:5000})
	assert.match(await code.textContent(), /shiftImageUp/)
	console.log('Verified feature, action and code links in Help')
}

// Intercept writes in the isolated renderer so local runs leave the
// system clipboard alone. An equal text path is insufficient evidence.
async function checkFreshEdits(viewer, home){
	const result = await viewer.evaluate(async home => {
		const path = requirejs('path')
		const dir = path.join(home, 'Literal filenames')
		requirejs('fs').mkdirSync(dir)
		const files = [['frame A.jpg',200], ['frame%20A.jpg',300], ['frame#2.jpg',400]]
		for(const [name,width] of files){
			await requirejs('sharp')({create:{width,height:100,channels:3,background:'red'}})
				.jpeg().toFile(path.join(dir,name)) }
		await ig.loadImages(dir)
		const clipboard = navigator.clipboard
		const old = Object.getOwnPropertyDescriptor(clipboard,'write')
		const received = []
		const write = async ([item]) => {
			const image = await createImageBitmap(await item.getType('image/png'))
			const name = path.basename(await (await item.getType('text/plain')).text())
			received.push([name,image.width])
			image.close() }
		Object.defineProperty(clipboard,'write',{value:write,configurable:true})
		try {
			for(const [name] of files){
				ig.focusImage(ig.data.order.find(id => path.basename(ig.images[id].path) === name))
				await ig.copy() }
			// A stale preview would put a different frame on the clipboard.
			const current = ig.images[ig.current]
			const saved = current.mtime
			current.preview = {'200px': './frame A.jpg'}
			current.mtime = new Date(0)
			try {
				await ig.copy(200)
				throw Error('Copy accepted a stale preview')
			} catch(err){
				if(!String(err).includes('Original changed since indexing')){ throw err }
			} finally {
				current.mtime = saved
				delete current.preview }
		} finally {
			if(old){ Object.defineProperty(clipboard,'write',old) }
			else { delete clipboard.write } }
		const untouched = ig.confirmClose()
		ig.sortImages('Name',true)
		const sorted = ig.confirmClose()
		await ig.loadImages(dir)
		ig.images[ig.current].comment = 'Print'
		ig.markChanged('images',[ig.current])
		const commented = ig.confirmClose()
		return {files,received,untouched,sorted,commented}
	},home)
	assert.deepEqual(result.received,result.files)
	assert.deepEqual([result.untouched,result.sorted,result.commented],[true,false,false])
	console.log('Verified literal clipboard filenames and fresh import prompts')
}

async function checkCropUndo(page, viewer){
	const state = await viewer.evaluate(async () => {
		const [a,b,c] = ig.data.order
		ig.shiftImageUp(a)
		ig.focusImage(b)
		await ig.saveIndex()
		const dir = ig.location.path
		await ig.loadIndex(dir)
		ig.focusImage(b)
		return {a,b,c,dir} })
	await page.bringToFront()
	await page.keyboard.press('F2')
	await viewer.waitForFunction(() => ig.cropped && ig.data.getImages().length === 2)
	await page.keyboard.press('Alt+ArrowRight')
	await viewer.waitForFunction(c => ig.data.getImages()[0] === c, state.c)
	await page.keyboard.press('Escape')
	await viewer.waitForFunction(() => !ig.cropped)
	await page.keyboard.press('u')
	const layout = await viewer.evaluate(async dir => {
		await ig.saveIndex()
		await ig.loadIndex(dir)
		return ig.data.ribbon_order.map(r => ig.data.getImages(r))
	},state.dir)
	assert.deepEqual(layout,[[state.a],[state.b,state.c]])
	console.log('Verified crop, move, uncrop, undo, save and reopen')

	// A ribbon move records a ribbon ID instead of individual positions.
	// Leaving that crop must also invalidate the inverse ribbon command.
	await viewer.evaluate(async ({b,c,dir}) => {
		ig.shiftImageDown(c)
		ig.focusImage(b)
		await ig.saveIndex()
		await ig.loadIndex(dir)
		ig.focusImage(b)
	}, state)
	await page.keyboard.press('Shift+F2')
	await viewer.waitForFunction(() => ig.cropped && ig.data.ribbon_order.length === 2)
	await page.keyboard.press('Alt+PageUp')
	await viewer.waitForFunction(b => ig.data.getImages(ig.data.ribbon_order[0])[0] === b, state.b)
	await page.keyboard.press('Escape')
	await viewer.waitForFunction(() => !ig.cropped && ig.data.ribbon_order.length === 3)
	await page.keyboard.press('u')
	const after = await viewer.evaluate(async dir => {
		await ig.saveIndex()
		await ig.loadIndex(dir)
		return ig.data.ribbon_order.map(r => ig.data.getImages(r))
	},state.dir)
	assert.deepEqual(after,[[state.a],[state.b],[state.c]])
	console.log('Verified ribbon undo after closing a crop')
}

// Use real disk-backed File objects so webUtils.getPathForFile goes through
// Electron. The HTML drop event itself is synthetic and needs no OS drag UI.
async function checkDroppedFiles(page, viewer, home, source){
	const cards = path.join(home, 'Cards')
	const files = ['red', 'blue'].map(color => {
		const file = path.join(cards, color, 'Кадр 01.jpg')
		fs.mkdirSync(path.dirname(file), {recursive:true})
		fs.copyFileSync(path.join(source, color + '.jpg'), file)
		return file })
	await viewer.evaluate(() => {
		const input = document.createElement('input')
		input.type = 'file'
		input.multiple = true
		input.id = 'test-drop'
		document.body.append(input) })
	await page.locator('#test-drop').setInputFiles(files)
	const loaded = await viewer.evaluate(() => {
		const input = document.querySelector('#test-drop')
		const dataTransfer = new DataTransfer()
		for(const file of input.files){ dataTransfer.items.add(file) }
		dataTransfer.items.add(new File(['test'], 'notes.txt', {type:'text/plain'}))
		ig.ribbons.viewer[0].dispatchEvent(new DragEvent('drop',
			{dataTransfer, bubbles:true, cancelable:true}))
		input.remove()
		return ig.data.order.map(gid => ig.images[gid].path) })
	assert.deepEqual(loaded.map(name => path.normalize(name)), files)
	// Check the shell arguments without opening a file manager on the host.
	const revealed = await viewer.evaluate(() => {
		const shell = requirejs('electron').shell
		const original = shell.showItemInFolder
		const calls = []
		try {
			shell.showItemInFolder = file => calls.push(file)
			for(const gid of ig.data.order){ ig.showInFolder(gid) }
			return calls
		} finally {
			shell.showItemInFolder = original } })
	assert.deepEqual(revealed, files)
	const dest = path.join(home, 'Dropped')
	await viewer.evaluate(async path => { await ig.exportIndex({path}) }, dest)
	fs.renameSync(cards, cards + '-offline')
	const paths = await viewer.evaluate(async path => {
		await ig.loadIndex(path)
		return ig.data.order.map(gid => ig.images[gid].path) }, dest)
	assert.equal(paths.length, 2)
	for(const [i, name] of paths.entries()){
		assert.ok(!path.isAbsolute(name))
		assert.deepEqual(fs.readFileSync(path.join(dest, name)),
			fs.readFileSync(path.join(source, ['red.jpg', 'blue.jpg'][i]))) }
	console.log('Reopened dropped photos with duplicate names offline')
}

async function checkClientReview(app, viewer, dir){
	const snapshot = () => fs.readdirSync(dir,{recursive:true}).sort()
		.filter(file => fs.statSync(path.join(dir,file)).isFile())
		.map(file => [file,fs.readFileSync(path.join(dir,file))])
	const before = snapshot()
	const warning = await viewer.evaluate(async () => {
		const img = ig.images[ig.data.getImages().at(-1)]
		const saved = img.size
		const alert = window.alert
		let warning
		try {
			window.alert = message => { warning = message }
			img.size = 0
			try {
				await ig.clientReview()
				throw Error('Client review reported success for a changed original')
			} catch(err){
				if(!String(err).includes('Original changed since indexing')){ throw err } }
			return warning
		} finally {
			img.size = saved
			window.alert = alert } })
	assert.match(warning || '', /Original changed since indexing/)
	assert.equal(app.windows().filter(w => w.url().endsWith('/review.html')).length, 0)
	console.log('Client review rejected a changed original')
	const session = await viewer.evaluate(() => [ig.current, ig.data.json(), ig.changes])
	const nativeFocus = process.platform === 'darwin'
	if(nativeFocus){
		await viewer.evaluate(() => { ig.toggleSlideshow('on') }) }
	const open = async () => {
		const [child] = await Promise.all([
			app.waitForEvent('window',{timeout:10000}),
			viewer.evaluate(() => { ig.clientReview() }),
		])
		await child.locator('#pick').waitFor()
		await child.waitForFunction(() => document.querySelector('img')?.naturalWidth > 0,
			null, {timeout:5000})
		return child }
	const child = await open()
	assert.deepEqual(await child.evaluate(() => [typeof require,typeof process,typeof ig]),
		['undefined','undefined','undefined'])
	assert.equal(await (await app.browserWindow(child)).evaluate(w =>
		w.webContents.getLastWebPreferences().sandbox), true)
	if(nativeFocus){
		await viewer.waitForFunction(() => document.appWindowFocused === false
			&& ig.toggleSlideshowTimer('?') === 'paused',null,{timeout:3500})
		// Start playback after the native blur, with the editor still
		// behind the client window. There is no second blur to wait for.
		assert.equal(await viewer.evaluate(() => {
			ig.toggleSlideshow('off')
			ig.toggleSlideshow('on')
			return ig.toggleSlideshowTimer('?')
		}), 'paused') }
	const original = await child.locator('#name').textContent()
	await child.keyboard.press('Space')
	await child.keyboard.press('ArrowRight')
	assert.notEqual(await child.locator('#name').textContent(),original)
	await child.locator('#filter').click()
	assert.equal(await child.locator('#name').textContent(),original)
	assert.equal(await child.locator('output').textContent(),'1 / 1')
	await child.keyboard.press('Space')
	assert.ok(await child.locator('#filter').isDisabled())
	await child.keyboard.press('Space')
	const closed = child.waitForEvent('close')
	await child.keyboard.down('Escape').catch(err => { if(!child.isClosed()){ throw err } })
	await closed
	if(nativeFocus){
		await viewer.focus()
		await viewer.waitForFunction(() => document.appWindowFocused === true
			&& ig.toggleSlideshowTimer('?') === 'running',null,{timeout:3500})
		await viewer.evaluate(() => { ig.toggleSlideshow('off') })
		console.log('Native window activation paused and resumed playback') }
	const reopened = await open()
	assert.ok(await reopened.locator('#copy').isDisabled())
	await reopened.close()
	assert.deepEqual(await viewer.evaluate(() => [ig.current, ig.data.json(), ig.changes]),session)
	assert.deepEqual(snapshot(),before)
	console.log('Client picks left the source and editor unchanged')
}

// Optional long run on a generated archive. One real JPEG backs all records
// so disk cache and decoder cost do not obscure growth in the ribbon DOM.
async function soak(page, viewer, home, src, seconds){
	const cdp = await page.context().newCDPSession(page)
	const root = path.join(home,'Soak')
	const index = path.join(root,'.ImageGrid')
	fs.mkdirSync(index,{recursive:true})
	fs.copyFileSync(path.join(src,'red.jpg'),path.join(root,'frame.jpg'))
	const count = 100000
	const order = Array.from({length:count}, (_,i) => 'frame'+i)
	const images = Object.fromEntries(order.map(id => [id,{id,path:'frame.jpg',orientation:0}]))
	const data = {version:'3.1',base:'r',current:order[0],order,ribbon_order:['r'],ribbons:{r:order}}
	for(const [key,value] of Object.entries({data,images})){
		fs.writeFileSync(path.join(index,'20260101000000-'+key+'.json'),JSON.stringify(value)) }
	await viewer.evaluate(async dir => { await ig.loadIndex(dir) },root)
	const start = Date.now()
	let steps = 0
	let last = -Infinity
	const samples = []
	while(Date.now()-start < seconds*1000){
		await viewer.evaluate(offset => {
			const n = ig.data.order.length
			const target = ig.data.order[(offset*9973)%n]
			ig.focusImage(target)
			if(ig.current !== target){ throw Error('Navigation missed '+target) }
			ig.nextImage()
			ig.prevImage()
			if(ig.current !== target){ throw Error('Navigation failed to return to '+target) }
		},++steps)
		await delay(150)
		if(Date.now()-last >= 15000 || Date.now()-start >= seconds*1000){
			await cdp.send('HeapProfiler.collectGarbage')
			const {usedSize} = await cdp.send('Runtime.getHeapUsage')
			const sample = await viewer.evaluate(() => ({
				images:document.querySelectorAll('.image').length,
				nodes:document.querySelectorAll('*').length,
				rssMiB:Math.round(process.memoryUsage().rss/1048576),
				count:ig.data.order.length,
			}))
			sample.heapMiB = Math.round(usedSize/1048576)
			sample.seconds = Math.round((Date.now()-start)/1000)
			sample.steps = steps
			console.log('Soak',JSON.stringify(sample))
			assert.equal(sample.count,count)
			assert.ok(sample.images > 0 && sample.images < 1000)
			samples.push(sample)
			last = Date.now() } }
	await cdp.detach()
	if(samples.length >= 5){
		const warm = samples[Math.floor(samples.length/2)]
		const end = samples.at(-1)
		assert.ok(end.heapMiB < warm.heapMiB*1.5+16, 'Retained heap grew during navigation')
		assert.ok(end.nodes < warm.nodes+500, 'Ribbon DOM grew during navigation') }
}

test().catch(err => {
	console.error(err)
	process.exitCode = 1 })
