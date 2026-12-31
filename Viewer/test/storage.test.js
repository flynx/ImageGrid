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

const date = '20260101000000'

test('a failed index write rejects with the file path and emits no success', async t => {
	const dir = await tempDir(t)
	const blocked = date + '-images.json'
	await fs.mkdir(path.join(dir, blocked))
	const logger = grid(dir).logger
	await assert.rejects(file.writeIndex({images: {}}, dir, date, null, logger), err => {
		assert.match(err.message, /images\.json/)
		return true
	})
	assert.ok(logger.events.includes('error'))
	assert.ok(!logger.events.includes('written'))
	assert.ok(!logger.events.includes('done'))
})

test('a failed save keeps edits and the history snapshot until retry succeeds', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const snapshot = ig.unsaved_index = {unsaved: true}
	const blocked = path.join(dir, '.ImageGrid')
	await fs.writeFile(blocked, 'existing file')
	await assert.rejects(ig.saveIndex(), /\.ImageGrid/)
	assert.equal(ig.changes, true)
	assert.equal(ig.location.from, undefined)
	assert.equal(ig.unsaved_index, snapshot)
	assert.equal(await fs.readFile(blocked, 'utf8'), 'existing file')
	await fs.rename(blocked, blocked + '.copy')
	const result = await ig.saveIndex()
	assert.equal(ig.changes, false)
	assert.equal(ig.location.from, result.date)
	assert.equal(ig.unsaved_index, undefined)
	assert.deepEqual((await file.loadIndex(dir))[dir].data.order, ig.data.order)
})

test('saving a merged index requires a separate target', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	ig.location.loaded = [dir + '/left', dir + '/right']
	await assert.rejects(ig.saveIndex(), /Export index/)
	assert.deepEqual(await fs.readdir(dir), [])
	assert.equal(ig.changes, true)
})
