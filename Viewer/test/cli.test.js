const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const {mkdtemp, mkdir, readdir, rm} = require('node:fs/promises')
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
