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

async function card(root){
	await fs.mkdir(root + '/.ImageGrid', {recursive:true})
	await fs.writeFile(root + '/one.jpg', 'unchanged')
	const ig = grid(root)
	ig.location.load = 'loadIndex'
	ig.location.loaded = [root]
	return ig
}

test('disconnected card cannot remove images from another root or lose tags', async t => {
	const root = await tempDir(t)
	const left = await card(root + '/A')
	const right = await card(root + '/B')
	right.data.tag('marked', right.data.current)
	left.merge(left, right)
	left.location.loaded.push(root + '/B')
	const before = left.data.json()
	const images = left.images.json()
	await fs.rename(root + '/B', root + '/offline')
	await assert.rejects(left.removeMissingImages(), {code:'ENOENT'})
	await assert.rejects(left.syncIndexWithDir(), /separately/)
	await assert.rejects(left.checkIndexPaths(), /separately/)
	await fs.rename(root + '/offline', root + '/B')
	assert.deepEqual(await left.removeMissingImages(), [])
	assert.deepEqual(left.data.json(), before)
	assert.deepEqual(left.images.json(), images)
	assert.equal(await fs.readFile(root + '/B/one.jpg', 'utf8'), 'unchanged')
})

test('inaccessible files abort removal before other missing files are cleared', async t => {
	const root = await tempDir(t)
	const ig = await card(root)
	ig.images = Images.fromArray([root + '/missing.jpg', root + '/one.jpg'], root)
	ig.data = Data.fromArray(ig.images.keys())
	const before = ig.data.json()
	const fse = require('fs-extra')
	const access = fse.access
	t.mock.method(fse, 'access', async (file, ...args) => {
		if(file.endsWith('one.jpg')){
			throw Object.assign(Error('permission denied'), {code:'EACCES'})
		}
		return access(file, ...args)
	})
	await assert.rejects(ig.removeMissingImages(), {code:'EACCES'})
	await assert.rejects(ig.checkIndexPaths(), {code:'EACCES'})
	assert.deepEqual(ig.data.json(), before)
	assert.equal(ig.images.length, 2)
})

test('a disconnected mount left as an empty directory is not an empty archive', async t => {
	const root = await tempDir(t)
	const ig = await card(root)
	const before = ig.data.json()
	await fs.rename(root + '/one.jpg', root + '/offline')
	await assert.rejects(ig.removeMissingImages(), /No originals/)
	await fs.rename(root + '/.ImageGrid', root + '/unmounted')
	await assert.rejects(ig.checkIndexPaths(), {code:'ENOENT'})
	assert.deepEqual(ig.data.json(), before)
})

test('a readable directory can still synchronize newly added and missing files', async t => {
	const root = await tempDir(t) + '/[images] set'
	const ig = await card(root)
	await fs.writeFile(root + '/two.jpg', 'new')
	await ig.syncIndexWithDir()
	assert.equal(ig.images.length, 2)
	await fs.rename(root + '/one.jpg', root + '/offline')
	await ig.syncIndexWithDir()
	assert.equal(ig.images.length, 1)
	assert.equal(ig.images[ig.data.order[0]].name, 'two')
	assert.equal(await fs.readFile(root + '/two.jpg', 'utf8'), 'new')
})

test('repair drops broken references only, preserving live files and their marks', async t => {
	const root = await tempDir(t)
	const ig = await card(root)
	ig.images = Images.fromArray([root + '/one.jpg', root + '/lost.jpg'], root)
	ig.data = Data.fromArray(ig.images.keys())
	const [live, lost] = ig.data.order
	ig.data.tag(['marked', 'bookmark'], live)
	await fs.writeFile(root + '/preview.jpg', 'preview')
	ig.images[live].preview = {'400px':'preview.jpg', '800px':'.ImageGrid/800px/broken.jpg'}
	ig.images[lost].preview = {'400px':'preview.jpg'}
	assert.deepEqual(await ig.checkIndexPaths(), [live, lost])
	assert.deepEqual(ig.images[live].preview, {'400px':'preview.jpg'})
	assert.equal(ig.images[lost].path, undefined)
	assert.deepEqual(ig.images[lost].preview, {'400px':'preview.jpg'})
	assert.deepEqual(ig.data.getTags(live).sort(), ['bookmark','marked'])
	assert.deepEqual(await ig.checkIndexPaths(), [])
	assert.equal(await fs.readFile(root + '/one.jpg', 'utf8'), 'unchanged')
})

test('literal card names containing brackets keep image stats and nested indexes', async t => {
	const root = await tempDir(t)
	const dir = root + '/[01] Фотографии'
	const ig = await card(dir)
	await fs.writeFile(dir + '/two.JPG', 'abcdef')
	await fs.writeFile(dir + '/notes.txt', 'ignore')
	await fs.mkdir(dir + '/.ImageGrid/80px')
	await fs.writeFile(dir + '/.ImageGrid/80px/abc - two.jpg', 'preview')
	const images = await ig.getImagesInPath(dir, true, true)
	assert.deepEqual(images.keys().map(id => images[id].size).sort(), [6, 9])
	assert.deepEqual(await file.getIndexes(dir), [dir + '/'])
	const previews = await file.loadPreviews(dir + '/.ImageGrid')
	assert.ok(previews[dir + '/.ImageGrid'].abc.preview['80px'].endsWith('two.jpg'))
})

test('index-like text in a parent folder cannot truncate the archive or preview path', async t => {
	const root = await tempDir(t)
	const dir = root + '/Trip.ImageGrid backup/card'
	await card(dir)
	await fs.mkdir(dir + '/.ImageGrid/80px')
	await fs.writeFile(dir + '/.ImageGrid/80px/abc - two.jpg', 'preview')
	assert.deepEqual(await file.getIndexes(root), [dir + '/'])
	const index = dir + '/.ImageGrid'
	const previews = await file.loadPreviews(index)
	assert.equal(previews[index].abc.preview['80px'], '.ImageGrid/80px/abc - two.jpg')
})
