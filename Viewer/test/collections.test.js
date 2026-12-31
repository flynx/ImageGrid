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
load('features/collections')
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
	const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'changes', 'tags', 'collections', '-ui'])
	ig.logger = {events: [], push(){return this}, emit(name){this.events.push(name)}}
	ig.images = Images.fromArray([dir + '/one.jpg'], dir)
	ig.data = Data.fromArray(ig.images.keys())
	ig.location.path = dir
	ig.markChanged('all')
	return ig
}

const date = '20260101000000'

async function saveCard(root, name){
	const ig = grid(root)
	const gid = ig.data.current
	const index = {
		images: ig.images.json(),
		data: ig.data.json(),
		collections: {[name]: {title:'Shortlist', count:1}},
	}
	index['collections/' + name + '/data'] = ig.data.json()
	await file.writeIndex(index, root + '/.ImageGrid', date)
	return gid
}

test('ambiguous source collection titles are reported, never loaded from another card', async t => {
	const dir = await tempDir(t)
	await saveCard(dir + '/A', 'a')
	await saveCard(dir + '/B', 'b')
	const ig = grid(dir)
	const warnings = []
	t.mock.method(console, 'warn', msg => warnings.push(msg))
	await ig.loadIndex(dir)
	assert.equal(ig.data.order.length, 2)
	assert.ok(warnings.some(text => text.includes('Source collections')))
	assert.ok(!ig.collections?.Shortlist)
	await assert.rejects(ig.collectionPathLoader('Shortlist', {path:'collections/a'}), /single source/)
	await assert.rejects(ig.saveIndex(dir + '/A'), /Export index/)
	await assert.rejects(ig.exportIndex({path:dir + '/B', 'clean-target':true}), /source/)
	assert.deepEqual(await fs.readdir(dir + '/A/.ImageGrid/collections'), ['a'])
	assert.deepEqual(await fs.readdir(dir + '/B/.ImageGrid/collections'), ['b'])
})

test('opening one card retains its collection path and order', async t => {
	const dir = await tempDir(t)
	const gid = await saveCard(dir, 'a')
	const ig = grid(dir)
	await ig.loadIndex(dir)
	const state = ig.collections.Shortlist
	assert.equal(state.path, 'collections/a')
	await ig.collectionPathLoader('Shortlist', state)
	assert.deepEqual(state.data.order, [gid])
})

test('recovering an earlier edit also pins lazy collections to that edit', async t => {
	const dir = await tempDir(t)
	const gid = await saveCard(dir, 'a')
	const index = dir + '/.ImageGrid'
	const next = '20260102000000'
	await fs.mkdir(index + '/.saving-' + next)
	await fs.writeFile(index + '/collections/a/' + next + '-data.json',
		JSON.stringify(Data.fromArray(['uncommitted']).json()))
	const ig = grid(dir)
	await ig.loadIndex(dir, date)
	const state = ig.collections.Shortlist
	await ig.collectionPathLoader('Shortlist', state)
	assert.deepEqual(state.data.order, [gid])
	await assert.rejects(ig.loadIndex(dir), /Unfinished save/)
})
