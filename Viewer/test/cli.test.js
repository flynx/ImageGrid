const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const {mkdtemp, mkdir, readdir, readFile, writeFile, rm} = require('node:fs/promises')
const os = require('node:os')
const {spawnSync} = require('node:child_process')
const sharp = require('sharp')

async function session(t){
	const dir = await mkdtemp(path.join(os.tmpdir(), 'imagegrid-cli-'))
	t.after(() => rm(dir, {recursive: true, force: true}))
	function run(...args){
		const res = spawnSync(process.execPath, [
			path.resolve(__dirname, '../ig.js'), '--no-progress', ...args,
		], {
			cwd: dir, encoding: 'utf8', timeout: 30000,
			env: {...process.env, HOME: dir, USERPROFILE: dir},
		})
		assert.ifError(res.error)
		return res
	}
	function ok(...args){
		const res = run(...args)
		assert.equal(res.status, 0, res.stderr + res.stdout)
		return res.stdout.trim()
	}
	return {dir, run, ok}
}

test('help never starts an update, and missing indexes set a failure status', async t => {
	const {dir, run, ok} = await session(t)
	assert.match(ok('update', '-h'), /Usage:/)
	assert.match(ok('init', '--help'), /Usage:/)
	assert.equal(ok('ls=.'), '')
	assert.ok(!(await readdir(dir)).includes('.ImageGrid'))
	const missing = run('info=missing')
	assert.notEqual(missing.status, 0)
	assert.match(missing.stderr, /Cannot load index at missing/)
})

test('ls reports roots once and can include nested indexes', async t => {
	const {dir, ok} = await session(t)
	for(const name of ['card', 'card/second', 'card2']){
		await mkdir(path.join(dir, name, '.ImageGrid'), {recursive: true}) }
	const paths = s => s.replaceAll('\\', '/').split(/\r?\n/).map(x => x.replace(/^\.\//, '')).sort()
	assert.deepEqual(paths(ok('ls=.')), ['card/', 'card2/'])
	assert.deepEqual(paths(ok('ls=.', '-r')), ['card/', 'card/second/', 'card2/'])
})

test('CLI indexes a shoot, appends a photo once, checks and exports the result', async t => {
	const {dir, ok} = await session(t)
	const card = 'Серия (RAW)'
	const root = path.join(dir, card)
	await mkdir(root)
	const photo = sharp({create: {
		width: 480, height: 320, channels: 3, background: '#308092',
	}}).jpeg()
	await photo.toFile(path.join(root, 'first.jpg'))
	ok('init=' + card)
	assert.match(ok('info=' + card), /Image count: 1/)
	await photo.toFile(path.join(root, 'next photo.jpg'))
	ok('update=' + card)
	ok('update=' + card)
	assert.match(ok('info=' + card), /Image count: 2/)
	const files = () => readdir(path.join(root, '.ImageGrid'))
	const before = await files()
	ok('repair=' + card, '--ro')
	assert.deepEqual(await files(), before)
	ok('export', 'from=' + card, 'to=' + path.join(dir, 'result'), '--image-size=120')
	const names = await readdir(path.join(dir, 'result'))
	assert.equal(names.length, 2)
	for(const name of names){
		const info = await sharp(path.join(dir, 'result', name)).metadata()
		assert.equal(info.width, 120) }
})

test('repeating init preserves the existing edit and adds only new files', async t => {
	const {dir, ok} = await session(t)
	const photo = sharp({create:{width:80, height:60, channels:3, background:'red'}}).jpeg()
	await photo.toFile(path.join(dir, 'first.jpg'))
	ok('init=.')
	const root = path.join(dir, '.ImageGrid')
	const files = await readdir(root)
	const name = files.find(name => name.endsWith('-images.json'))
	const images = JSON.parse(await readFile(path.join(root, name)))
	const id = Object.keys(images).find(id => images[id].path)
	images[id].orientation = 90
	await writeFile(path.join(root, name), JSON.stringify(images))
	ok('init=.')
	assert.deepEqual((await readdir(root)).sort(), files.sort())
	await photo.toFile(path.join(dir, 'second.jpg'))
	ok('init=.')
	const latest = (await readdir(root)).filter(name => name.endsWith('-images.json')).sort().pop()
	const updated = JSON.parse(await readFile(path.join(root, latest)))
	assert.equal(Object.values(updated).filter(image => image.path).length, 2)
	assert.equal(updated[id].orientation, 90)
})

test('update does not import photos from a parent into its only nested index', async t => {
	const {dir, run, ok} = await session(t)
	await mkdir(path.join(dir, 'card'))
	const photo = sharp({create:{width:80, height:60, channels:3, background:'red'}}).jpeg()
	await photo.toFile(path.join(dir, 'card', 'one.jpg'))
	await photo.toFile(path.join(dir, 'unrelated.jpg'))
	ok('init=card')
	const root = path.join(dir, 'card', '.ImageGrid')
	const before = await readdir(root)
	const res = run('update=.')
	assert.notEqual(res.status, 0)
	assert.match(res.stderr, /No index in/)
	assert.deepEqual(await readdir(root), before)
})

test('init refuses an unknown index version without creating a newer snapshot', async t => {
	const {dir, run} = await session(t)
	const root = path.join(dir, '.ImageGrid')
	await mkdir(root)
	await writeFile(path.join(root, '20260101000000-data.json'), '{"version":"9.0","order":[]}')
	const res = run('init=.')
	assert.notEqual(res.status, 0)
	assert.match(res.stderr, /Unsupported ImageGrid data version/)
	assert.deepEqual(await readdir(root), ['20260101000000-data.json'])
})

test('initializing an empty folder reports the missing input before writing', async t => {
	const {dir, run} = await session(t)
	const result = run('init=.')
	assert.notEqual(result.status, 0)
	assert.match(result.stderr, /No images found/)
	assert.ok(!(await readdir(dir)).includes('.ImageGrid'))
})

test('CLI lists and exports a lazy collection by title or ID after two updates', async t => {
	const {dir, ok, run} = await session(t)
	const root = path.join(dir,'card')
	await mkdir(root)
	const photo = color => sharp({create:{width:80,height:60,channels:3,background:color}}).jpeg()
	await photo('red').toFile(path.join(root,'first.jpg'))
	ok('init=card')
	const index = path.join(root,'.ImageGrid')
	const data = (await readdir(index)).find(f=>f.endsWith('-data.json'))
	const stamp = data.split('-')[0]
	const title = 'Мой отбор'
	const group = path.join(index,'collections','chosen')
	await mkdir(group,{recursive:true})
	await writeFile(path.join(index,stamp+'-collections.json'),JSON.stringify({chosen:{title,count:1}}))
	await writeFile(path.join(group,data),await readFile(path.join(index,data)))
	await photo('blue').toFile(path.join(root,'second.jpg'))
	ok('update=card')
	ok('update=card')
	assert.match(ok('info=card'),/Image count: 2/)
	assert.equal(ok('collections=card'),title)
	assert.equal(ok('collections=card','--full'),'chosen '+title)
	const exportArgs = (name,dest) => ['export','from=card','collection='+name,'to='+path.join(dir,dest)]
	for(const [name,dest] of [[title,'title'],['chosen','gid']]){
		ok(...exportArgs(name,dest))
		const photos = await readdir(path.join(dir,dest))
		assert.equal(photos.length,1)
		const pixel = await sharp(path.join(dir,dest,photos[0])).raw().toBuffer()
		assert.ok(pixel[0]>240 && pixel[2]<10) }
	assert.notEqual(run(...exportArgs('unknown','bad')).status,0)
	await writeFile(path.join(group,data),'broken')
	const bad = run(...exportArgs(title,'damaged'))
	assert.notEqual(bad.status,0)
	assert.match(bad.stderr,/data.json/)
})
