const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {Data} = load('imagegrid/data')
const {Images} = load('imagegrid/images')
const {ImageGridFeatures} = load('features/core')
for(const name of ['base', 'sort', 'location', 'tags', 'collections', 'marks', 'filesystem']){
	load('features/' + name)
}

const initial = ['a', 'b', 'c', 'd', 'e']
function editor(...features){
	const ig = ImageGridFeatures.setup([
		'base', 'edit', 'cache', 'sort', 'crop', 'tags', 'index-format', ...features,
	])
	ig.data = Data.fromArray(initial.slice())
	ig.images = Images.fromJSON(Object.fromEntries(initial.map(id =>
		[id, {id, path: id + '.jpg', name: id}])))
	ig.focusImage('c')
	return ig
}

test('saving a manual edit keeps named sorts and the sort cache across an index round trip', () => {
	const ig = editor()
	ig.saveOrder('Original')
	ig.sortImages('Name')
	ig.cacheOrder()
	ig.shiftImageLeft()
	const moved = ['a', 'c', 'b', 'd', 'e']
	const {index} = ig.prepareIndexForWrite(null, true)
	assert.deepEqual(index.sort_order, {Original: initial, Manual: moved})
	assert.equal(index.data.sort_order, undefined)
	const fresh = editor()
	fresh.load(fresh.prepareIndexForLoad(JSON.parse(JSON.stringify(index))))
	assert.deepEqual(fresh.data.sort_cache.Name, initial)
	assert.deepEqual(fresh.data.order, moved)
	fresh.loadOrder('Original')
	assert.deepEqual(fresh.data.order, initial)
	fresh.loadOrder('Manual')
	assert.deepEqual(fresh.data.order, moved)
	assert.equal(fresh.current, 'c')
})

test('partial saves can write order changes alone, using the default name', () => {
	const ig = editor()
	ig.markChanged('none')
	ig.saveOrder()
	const {index} = ig.prepareIndexForWrite()
	assert.deepEqual(index.sort_order, {Manual: initial})
	assert.equal(index['sort_order-diff'], undefined)
	assert.equal(index.data, undefined)
})

test('an older saved order cannot drop new photos or resurrect removed ones', () => {
	const ig = editor()
	ig.data.sort_order = {Old: ['e', 'b', 'removed', 'b', 'c']}
	ig.loadOrder('Old')
	assert.deepEqual(ig.data.order, ['e', 'b', 'c', 'a', 'd'])
	assert.deepEqual(ig.data.getImages(), ig.data.order)
	ig.loadOrder('Old', true)
	assert.deepEqual(ig.data.order, ['d', 'a', 'c', 'b', 'e'])
})

function switchTo(ig, title){
	return new Promise(resolve => {
		ig.one('collectionLoading.post', () => resolve())
		ig.loadCollection(title)
	})
}

test('full sessions retain collection crop depth, focus, renamed tags and saved orders', async () => {
	const ig = editor('collections')
	ig.data.tag('people/child', 'c')
	ig.data.tags.replace('people/child', 'people/kid')
	ig.saveOrder('Original')
	ig.shiftImageLeft()
	ig.crop(['b', 'c', 'd'])
	ig.crop(['c', 'd'])
	ig.saveCollection('Series', 'crop')
	ig.saveCollection('Selection', 'current')
	ig.uncropAll()
	const fresh = editor('collections')
	fresh.load(JSON.parse(JSON.stringify(ig.json('full'))))
	assert.equal(fresh.collections.Series.data.current, 'c')
	await switchTo(fresh, 'Series')
	assert.deepEqual(fresh.data.getImages(), ['c', 'd'])
	assert.deepEqual(fresh.data.tags.values('people/kid'), ['c'])
	assert.equal(fresh.crop_stack.length, 2)
	fresh.uncrop()
	assert.deepEqual(fresh.data.getImages(), ['c', 'b', 'd'])
	await switchTo(fresh, 'Selection')
	assert.equal(fresh.crop_stack?.length || 0, 0)
	fresh.loadOrder('Original')
	assert.deepEqual(fresh.data.order, ['c', 'd'])
	await switchTo(fresh, '$ALL')
	assert.equal(fresh.current, 'c')
	assert.deepEqual(fresh.data.order, ['a', 'c', 'b', 'd', 'e'])
	fresh.loadOrder('Original')
	assert.deepEqual(fresh.data.order, initial)
	assert.deepEqual(fresh.data.tags.values('people/kid'), ['c'])
})

test('group covers, focus and saved sequences survive an independent collection clone', () => {
	const ig = editor()
	ig.data = Data.fromJSON({
		version: '3.1',
		current: 'c',
		order: ['a', 'cover', 'b', 'c'],
		ribbon_order: ['r'],
		ribbons: {r: ['cover', 'c']},
		groups: {cover: ['a', 'b']},
	})
	ig.saveOrder('Print')
	const snapshot = ig.data.clone()
	snapshot.sort_order.Print.reverse()
	assert.deepEqual(ig.data.sort_order.Print, ig.data.order)
	const fresh = Data.fromJSON(snapshot.json())
	assert.equal(fresh.current, 'c')
	assert.deepEqual(fresh.getImages(), ['cover', 'c'])
	fresh.expandGroup('cover')
	assert.deepEqual(fresh.getImages(), ['a', 'b', 'c'])
})

test('only actual moves switch to manual order and undo restores the named sort', () => {
	const ig = editor('journal')
	ig.updateJournalableActions()
	ig.sortImages('Name')
	ig.focusImage('a')
	ig.markChanged('none')
	ig.shiftImageLeft()
	assert.equal(ig.changes, false)
	assert.equal(ig.data.sort_method, 'Name')
	ig.shiftImageRight()
	assert.equal(ig.data.sort_method, 'Manual')
	ig.undo()
	assert.equal(ig.data.sort_method, 'Name')
	assert.deepEqual(ig.data.order, initial)
	ig.redo()
	assert.equal(ig.data.sort_method, 'Manual')
})
