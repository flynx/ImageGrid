const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {Data} = load('imagegrid/data')
const {Images} = load('imagegrid/images')
const file = load('imagegrid/file')
load('features/history')
load('features/location')
load('features/recover')
load('features/tags')
load('features/filesystem')
const {ImageGridFeatures} = load('features/core')

async function tempDir(t){
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'imagegrid-'))
	t.after(() => fs.rm(dir, {recursive: true, force: true}))
	return dir.replaceAll('\\', '/')
}

function grid(dir){
	const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'changes', 'tags', '-ui'])
	ig.logger = {events: [], push(){return this}, emit(name){this.events.push(name)}}
	ig.images = Images.fromArray([dir + '/one.jpg'], dir)
	ig.data = Data.fromArray(ig.images.keys())
	ig.location.path = dir
	ig.markChanged('all')
	return ig
}

const sharp = require('sharp')

async function jpeg(filename, size){
	await sharp({create: {
		width: size, height: 100, channels: 3, background: '#605550',
	}}).jpeg().toFile(filename)
}

async function fixture(t){
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	const target = dir + '/copy'
	const options = {path:target, 'export-mode':'copy best match'}
	await jpeg(dir + '/one.jpg', 1600)
	await jpeg(dir + '/small preview.jpg', 400)
	await jpeg(dir + '/large.jpg', 1200)
	ig.images[gid].preview = {'400px':'small preview.jpg', '1200px':'large.jpg'}
	return {dir, ig, gid, target, options}
}

async function exported(target, gid){
	const index = (await file.loadIndex(target))[target]
	assert.deepEqual(index.data.order, [gid])
	const image = index.images[gid]
	assert.equal(image.base_path, undefined)
	for(const name of [image.path, ...Object.values(image.preview || {})]){
		await fs.access(path.join(target, name))
	}
	return image
}

test('copy best match uses the largest preview within the limit, including an exact match', async t => {
	const {ig, gid, options, target} = await fixture(t)
	for(const [limit, width] of [[800,400],[1200,1200]]){
		const path = target + limit
		await ig.exportIndex({...options, path}, limit)
		const image = await exported(path, gid)
		assert.equal((await sharp(path + '/' + image.path).metadata()).width, width)
	}
	assert.equal(Object.keys(ig.images[gid].preview).length, 2)
})

test('an explicit preview-only export excludes the original and its aliases', async t => {
	const {ig, gid, options, target} = await fixture(t)
	ig.images[gid].preview['1600px'] = 'one.jpg'
	await ig.exportIndex(options, null, false)
	const image = await exported(target, gid)
	assert.equal((await sharp(target + '/' + image.path).metadata()).width, 1200)
	await assert.rejects(fs.access(target + '/one.jpg'), {code:'ENOENT'})
	await assert.rejects(ig.exportIndex({...options, path:target + '-tiny'}, 200, false), /No matching preview/)
	delete ig.images[gid].preview
	await assert.rejects(ig.exportIndex({...options, 'include-original':false}), /No matching preview/)
})

test('default export preserves the original and all previews', async t => {
	const {ig, gid, dir, target} = await fixture(t)
	await ig.exportIndex(target)
	const image = await exported(target, gid)
	assert.equal(Object.keys(image.preview).length, 2)
	assert.deepEqual(await fs.readFile(target + '/' + image.path), await fs.readFile(dir + '/one.jpg'))
})

test('a hard link to the original does not qualify as a preview', async t => {
	const {ig, gid, dir, options} = await fixture(t)
	await fs.link(dir + '/one.jpg', dir + '/alias.jpg')
	ig.images[gid].preview = {'400px':'alias.jpg'}
	await assert.rejects(ig.exportIndex(options, 800, false), /No matching preview/)
})

test('a failed copy does not publish an index or displace existing work', async t => {
	const {ig, dir, target, options} = await fixture(t)
	await fs.mkdir(target)
	await fs.writeFile(target + '/notes', 'keep')
	await fs.unlink(dir + '/small preview.jpg')
	await assert.rejects(ig.exportIndex({...options, 'clean-target':true}, 800), {code:'ENOENT'})
	assert.deepEqual(await fs.readdir(target), ['notes'])
	await assert.rejects(ig.exportIndex({...options, path:dir, 'clean-target':true}), /source/)
	await fs.access(dir + '/one.jpg')
})

test('a resize rejection aborts the export before publishing the index', async t => {
	const {ig, target} = await fixture(t)
	ig.makeResizedImage = async () => { throw Error('resize failed') }
	await assert.rejects(ig.exportIndex({path:target, 'export-mode':'resize'}, 800), /resize failed/)
	await assert.rejects(fs.access(target), {code:'ENOENT'})
})

test('read-only index checks report changes without saving', async () => {
	const check = load('features/filesystem').FileSystemLoader.actions.checkIndex.func
	const context = {
		indexCheckerActions: ['scan'],
		scan: () => ['frame'],
		saveIndex: () => assert.fail('unexpected save'),
	}
	assert.deepEqual(await check.call(context, {readOnly: true, linked: false}), [['frame']])
})
