const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {ImageGridFeatures, queueHandler} = load('features/core')

test('a late preview batch starts a fresh queue after the first batch finishes', async () => {
	const ig = ImageGridFeatures.setup(['tasks', '-ui'])
	const gate = Promise.withResolvers()
	const visited = []
	const process = queueHandler('Preview batch', (queue, items) => items, item => {
		visited.push(item)
		return item
	})
	const late = process.call(ig, gate.promise)
	await process.call(ig, ['first'])
	gate.resolve(['second'])
	await late
	assert.deepEqual(visited, ['first', 'second'])
})

test('failed input preparation reaches the caller without leaving an empty queue', async () => {
	const ig = ImageGridFeatures.setup(['tasks', '-ui'])
	const process = queueHandler('Preview batch', async () => {
		throw Error('cannot prepare preview')
	}, () => assert.fail('unexpected preview'))
	await assert.rejects(process.call(ig, ['photo']), /cannot prepare preview/)
	assert.equal(ig.queues['Preview batch'], undefined)
})

test('empty asynchronous input completes without starting a queue', async () => {
	const ig = ImageGridFeatures.setup(['tasks', '-ui'])
	const process = queueHandler('No previews', async () => [], () => assert.fail('unexpected preview'))
	assert.deepEqual(await process.call(ig, ['photo']), [])
	assert.equal(ig.queues['No previews'], undefined)
})
