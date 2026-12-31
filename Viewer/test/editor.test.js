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
