// Run with playwright-core on NODE_PATH against an extracted desktop ZIP.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {setTimeout: delay} = require('node:timers/promises')
const {_electron} = require('playwright-core')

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
		process.exit(1) }, 90000)
	try {
		app = await _electron.launch({cwd, executablePath, args, env, timeout: 30000})
		assert.ok(await app.evaluate(({app}) => app.isPackaged))
		const userData = await app.evaluate(({app}) => app.getPath('userData'))
		assert.equal(fs.realpathSync(userData), fs.realpathSync(profile))
		let page
		for(let i = 0; i < 300 && !page; i++){
			page = app.windows().find(p => p.url().endsWith('/index.html'))
			if(!page){ await delay(50) } }
		assert.ok(page, 'The main window never opened')
		await page.waitForFunction(() => window.ig && ig.isReady() && ig.ribbons && ig.data)
		// Intercept only the native confirmation dialog in this test process.
		// Cancel must leave the unsaved session running and able to save.
		await app.evaluate(({dialog}) => {
			globalThis.discardPrompts = 0
			dialog.showMessageBoxSync = (win, options) => {
				if(options.buttons?.[1] !== 'Discard changes'){
					throw new Error(options.message) }
				globalThis.discardPrompts++
				return 0 } })
		const result = await page.evaluate(async home => {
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
			await ig.loadImages(dir)
			if(!ig.confirmClose()){
				throw new Error('Unedited folders should close without prompting') }
			const selected = ig.data.order[1]
			ig.shiftImageUp(selected)
			ig.data.tag('pick', selected)
			ig.close()
			return {dir, out, selected}
		}, home)
		for(let i = 0; i < 50 && !await app.evaluate(() => globalThis.discardPrompts); i++){
			await delay(50) }
		assert.equal(await app.evaluate(() => globalThis.discardPrompts), 1)
		const reopened = await page.evaluate(async ({dir, out, selected}) => {
			const fs = requirejs('fs')
			const sharp = requirejs('sharp')
			const path = requirejs('path')
			if(!ig.isReady() || !ig.changes){
				throw new Error('Cancel lost the unsaved session') }
			await ig.saveIndex(dir)
			ig.data.untag('pick', selected)
			await ig.loadIndex(dir)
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
			await app.browserWindow(page).then(win => win.evaluate(w => w.focus()))
			const expected = await page.evaluate(async () => {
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
		console.log('Desktop package verified on', process.platform, process.arch)
	} finally {
		// Do not strand a failed test behind the intercepted cancel response.
		await app?.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 1 }).catch(() => {})
		await app?.close()
		clearTimeout(timeout)
		fs.rmSync(home, {recursive: true, force: true, maxRetries: 5}) }
}

test().catch(err => {
	console.error(err)
	process.exitCode = 1 })
