const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {Data} = load('imagegrid/data')
const {ImageGridFeatures} = load('features/core')
load('features/base')

function editor(data = Data.fromArray(['a', 'b', 'c', 'd', 'e'])){
	const ig = ImageGridFeatures.setup(['base', 'edit', 'journal', 'cache', 'crop'])
	ig.data = data
	ig.updateJournalableActions()
	ig.focusImage('c')
	return ig
}

function ribbons(ig){
	return ig.data.ribbon_order.map(id => ig.data.getImages(id))
}

function bounds(ig, first, last){
	ig.firstGlobalImage()
	assert.equal(ig.current, first)
	assert.ok(ig.current_ribbon)
	ig.lastGlobalImage()
	assert.equal(ig.current, last)
	assert.ok(ig.current_ribbon)
}

test('global navigation respects nested crops across ribbons and uncrops in order', () => {
	const ig = editor()
	ig.data.shiftImageUp('b')
	ig.data.shiftImageDown('d')
	const original = ribbons(ig)
	ig.crop(['b', 'c', 'd'])
	bounds(ig, 'b', 'd')
	ig.crop(['c'])
	bounds(ig, 'c', 'c')
	ig.uncrop()
	bounds(ig, 'b', 'd')
	ig.uncrop()
	assert.deepEqual(ribbons(ig), original)
	bounds(ig, 'a', 'e')
})

test('global navigation skips hidden members of collapsed groups', () => {
	const ig = editor(Data.fromJSON({
		version: '3.1',
		order: ['a', 'cover', 'c', 'd', 'e'],
		ribbon_order: ['top', 'base'],
		ribbons: {top: ['d'], base: ['cover', 'c']},
		groups: {cover: ['a', 'e']},
	}))
	bounds(ig, 'cover', 'd')
	ig.firstImage(true)
	assert.equal(ig.current, 'cover')
	ig.lastImage('global')
	assert.equal(ig.current, 'd')
})

function threeRibbons(){
	const ig = editor()
	ig.data.shiftImageUp('a')
	ig.data.shiftImageDown('e')
	return ig
}

test('moving an explicit image to an edge preserves focus and global order', () => {
	const ig = threeRibbons()
	ig.focusImage('b')
	ig.shiftImageToBottom('c')
	assert.deepEqual(ribbons(ig), [['a'], ['b', 'd'], ['c', 'e']])
	ig.shiftImageToTop('c')
	assert.deepEqual(ribbons(ig), [['a', 'c'], ['b', 'd'], ['e']])
	assert.equal(ig.current, 'b')
	assert.deepEqual(ig.data.order, ['a', 'b', 'c', 'd', 'e'])
})

test('moving the current image to the bottom keeps focus on its neighbour', () => {
	const ig = threeRibbons()
	ig.shiftImageToBottom()
	assert.deepEqual(ribbons(ig), [['a'], ['b', 'd'], ['c', 'e']])
	assert.equal(ig.current, 'd')
})

function state(ig){
	return {
		ribbons: ribbons(ig),
		base: ig.data.getRibbonOrder('base'),
		order: [...ig.data.order],
		current: ig.current,
		marked: ig.data.tags.values('marked'),
		bookmarks: ig.data.tags.values('bookmark'),
	}
}

for(const move of ['shiftImageUpNewRibbon', 'shiftImageDownNewRibbon']){
	test(move + ' is undone and redone one gesture at a time', () => {
		const ig = editor()
		ig.data.tag('marked', 'c').tag('bookmark', 'd')
		const before = state(ig)
		ig[move]()
		const once = state(ig)
		ig[move]()
		const twice = state(ig)
		ig.undo()
		assert.deepEqual(state(ig), once)
		ig.undo()
		assert.deepEqual(state(ig), before)
		ig.redo()
		assert.deepEqual(state(ig), once)
		ig.redo()
		assert.deepEqual(state(ig), twice)
	})
}

test('undo recreates the source ribbon and its base identity after the last image moves', () => {
	const ig = threeRibbons()
	ig.data.setBase('a')
	const before = state(ig)
	const base = ig.base
	ig.shiftImageToBottom('a')
	const after = state(ig)
	assert.deepEqual(after.ribbons, [['b', 'c', 'd'], ['a', 'e']])
	ig.undo()
	assert.deepEqual(state(ig), before)
	assert.equal(ig.base, base)
	ig.redo()
	assert.deepEqual(state(ig), after)
})

test('undoing a vertical move restores a removed middle ribbon', () => {
	const ig = threeRibbons()
	ig.shiftImageUp('b')
	ig.shiftImageDown('d')
	const before = state(ig)
	ig.shiftImageDown()
	ig.undo()
	assert.deepEqual(state(ig), before)
})

test('batch redo replays dependent gestures in chronological order', () => {
	const ig = threeRibbons()
	const before = state(ig)
	ig.shiftImageToTop()
	ig.shiftImageDownNewRibbon()
	const after = state(ig)
	ig.undo(2)
	assert.deepEqual(state(ig), before)
	ig.redo(2)
	assert.deepEqual(state(ig), after)
})

test('undo restores an empty ribbon pruned by a vertical move', () => {
	const ig = editor()
	ig.data.newRibbon('c', 'below')
	const before = state(ig)
	ig.shiftImageUp()
	ig.undo()
	assert.deepEqual(state(ig), before)
})

test('visible endpoints do not materialize the complete sequence for navigation', t => {
	const ig = threeRibbons()
	const getImages = t.mock.method(ig.data, 'getImages')
	bounds(ig, 'a', 'e')
	assert.ok(getImages.mock.calls.every(call => call.arguments[0] != 'loaded'))
})

for(const [action, end] of [['shiftImageToTop', 'a'], ['shiftImageToBottom', 'e']]){
	test(action + ' on the destination ribbon leaves focus, history and edits untouched', () => {
		const ig = threeRibbons()
		ig[action]('c')
		ig.focusImage(end)
		ig.markChanged('none')
		const before = state(ig)
		ig[action]()
		ig[action]('c')
		assert.deepEqual(state(ig), before)
		assert.equal(ig.changes, false)
		assert.equal(ig.journal.length, 1)
		ig.undo()
		assert.deepEqual(ribbons(ig), [['a'], ['b', 'c', 'd'], ['e']])
	})
}

test('edge shortcuts on a single ribbon leave redo available', () => {
	const ig = editor()
	ig.shiftImageUp()
	ig.undo()
	const before = state(ig)
	ig.shiftImageToTop()
	ig.shiftImageToBottom()
	assert.deepEqual(state(ig), before)
	ig.redo()
	assert.deepEqual(ribbons(ig), [['c'], ['a', 'b', 'd', 'e']])
})

for(const [action, end] of [['shiftRibbonUp', 'a'], ['shiftRibbonDown', 'e']]){
	test(action + ' ignores the boundary and undoes by ribbon ID', () => {
		const ig = threeRibbons()
		ig.focusImage(end)
		ig.markChanged('none')
		const before = state(ig)
		ig[action]()
		assert.equal(ig.changes, false)
		assert.equal(ig.journal?.length || 0, 0)
		ig.undo()
		assert.deepEqual(state(ig), before)
		ig[action](1)
		const after = state(ig)
		assert.notDeepEqual(after.ribbons, before.ribbons)
		ig.undo()
		assert.deepEqual(state(ig), before)
		ig.redo()
		assert.deepEqual(state(ig), after)
	})
}

test('changing the base ribbon captures the previous base before the edit', () => {
	const ig = threeRibbons()
	const before = state(ig)
	ig.setBaseRibbon('a')
	assert.equal(ig.base, ig.data.getRibbon('a'))
	ig.setBaseRibbon('a')
	assert.equal(ig.journal.length, 1)
	ig.undo()
	assert.deepEqual(state(ig), before)
	ig.redo()
	assert.equal(ig.base, ig.data.getRibbon('a'))
})

for(const action of ['travelImageUp', 'travelImageDown']){
	test(action + ' restores a removed middle ribbon and its base identity', () => {
		const ig = threeRibbons()
		ig.data.shiftImageUp('b')
		ig.data.shiftImageDown('d')
		const before = state(ig)
		const base = ig.base
		ig[action]()
		const after = state(ig)
		assert.equal(after.ribbons.length, 2)
		assert.equal(after.current, 'c')
		ig.undo()
		assert.deepEqual(state(ig), before)
		assert.equal(ig.base, base)
		ig.redo()
		assert.deepEqual(state(ig), after)
	})
}

for(const [action, end, target] of [
	['shiftImageLeft', 'a', 'c'],
	['shiftImageRight', 'e', 'a'],
]){
	test(action + ' at the edge cannot move an image on undo', () => {
		const ig = editor()
		ig.focusImage(end)
		const before = state(ig)
		ig.markChanged('none')
		ig[action]()
		assert.equal(ig.changes, false)
		assert.equal(ig.journal?.length || 0, 0)
		ig.undo()
		assert.deepEqual(state(ig), before)
	})

	test(action + ' restores global order across sparse ribbons', () => {
		const ig = editor()
		ig.data.shiftImageUp('b')
		ig.focusImage(target)
		const before = state(ig)
		ig[action]()
		const after = state(ig)
		assert.notDeepEqual(after.order, before.order)
		ig.undo()
		assert.deepEqual(state(ig), before)
		ig.redo()
		assert.deepEqual(state(ig), after)
	})
}

test('undo restores the separate origins of images moved together', () => {
	const ig = threeRibbons()
	const before = state(ig)
	ig.shiftImageRight(['a', 'c'])
	assert.notDeepEqual(state(ig), before)
	ig.undo()
	assert.deepEqual(state(ig), before)
})

for(const action of ['shiftRibbonUp','setBaseRibbon','reverseRibbons','reverseImages']){
	for(const replay of ['undo','redo']){
		test(replay+' after closing a crop cannot apply '+action+' to the main archive',()=>{
			const ig = threeRibbons()
			ig.data.setBase('e')
			const main = state(ig)
			ig.cropOutRibbonsBelow()
			const crop = state(ig)
			if(action==='setBaseRibbon'){ ig.focusImage('a') }
			ig[action]()
			assert.notDeepEqual(state(ig),crop)
			if(replay==='redo'){ ig.undo() }
			ig.uncrop()
			ig[replay]()
			assert.deepEqual(ribbons(ig),main.ribbons)
			assert.deepEqual(ig.data.order,main.order)
			assert.equal(ig.data.getRibbonOrder('base'),main.base)
		})
	}
}

test('closing a nested crop retains undo and redo for its parent ribbon move',()=>{
	const ig = threeRibbons()
	const before = ribbons(ig)
	ig.crop(ig.data.order)
	ig.shiftRibbonUp()
	const moved = ribbons(ig)
	assert.notDeepEqual(moved,before)
	ig.crop(ig.data.order)
	ig.reverseRibbons()
	ig.uncrop()
	ig.undo()
	assert.deepEqual(ribbons(ig),before)
	ig.redo()
	assert.deepEqual(ribbons(ig),moved)
	ig.uncrop()
	assert.deepEqual(ribbons(ig),before)
})

test('batch redo preserves the new ribbon ID targeted by the next move', () => {
	const ig = threeRibbons()
	ig.shiftImageUpNewRibbon('b')
	const target = ig.data.getRibbon('b')
	ig.shiftImageUp('c')
	const after = state(ig)
	ig.undo(2)
	ig.redo(2)
	assert.deepEqual(state(ig), after)
	assert.equal(ig.data.getRibbon('c'), target)
})
