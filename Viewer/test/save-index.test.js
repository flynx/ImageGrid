// Run from Viewer/ with node --test test/save-index.test.js
var test = require('node:test')
var assert = require('node:assert/strict')
var fs = require('node:fs')
var os = require('node:os')
var path = require('node:path')

var load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], function(){ return require('../package.json') })
var data = load('imagegrid/data')
var images = load('imagegrid/images')
var file = load('imagegrid/file')
load('features/location')
load('features/history')
load('features/recover')
load('features/tags')
load('features/comments')
load('features/filesystem')
var core = load('features/core')

function tempDir(t){
	var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imagegrid-')).replaceAll('\\', '/')
	t.after(function(){ fs.rmSync(dir, {recursive: true, force: true}) })
	return dir }

test('a file blocking the index directory remains untouched', async function(t){
	var target = tempDir(t) +'/.ImageGrid'
	fs.writeFileSync(target, 'existing file')
	await assert.rejects(file.writeIndex({}, target, '20270101000000'), /\.ImageGrid/)
	assert.equal(fs.readFileSync(target, 'utf8'), 'existing file')
})

function photoIndex(dir, events=[]){
	var ig = core.ImageGridFeatures.setup([
		'lifecycle', 'fs-writer', 'fs-save-history', 'cache', 'changes', 'tags', '-ui'])
	ig.logger = {push(){ return this }, emit(name, value){ events.push([name, value]) }}
	ig.images = images.Images.fromArray([dir +'/one.jpg'], dir)
	ig.data = data.Data.fromArray(ig.images.keys())
	ig.location.path = dir
	ig.comments = {}
	return ig }

test('a failed index write keeps the edit and comment available for retry', async function(t){
	var dir = tempDir(t)
	var events = []
	var ig = photoIndex(dir, events)
	ig.setSaveComment('first pick')
	ig.markChanged('all')
	var snapshot = ig.unsaved_index = ig.json()

	// Block just one file, even when running with elevated permissions.
	var blocked
	ig.one('prepareIndexForWrite', function(index){
		blocked = dir +'/.ImageGrid/'+ index.date +'-images.json'
		fs.mkdirSync(blocked, {recursive: true}) })
	await assert.rejects(ig.saveIndex(), /images\.json/)
	assert.ok(events.some(([name]) => name == 'error'))
	assert.ok(!events.some(([name]) => name == 'done'))
	assert.ok(!events.some(([name, value]) => name == 'written' && value.endsWith('-images.json')))
	assert.equal(ig.changes, true)
	assert.equal(ig.location.from, undefined)
	assert.equal(ig.unsaved_index, snapshot)
	assert.equal(ig.getSaveComment(), 'first pick')

	fs.rmdirSync(blocked)
	var saved = await ig.saveIndex()
	assert.equal(ig.changes, false)
	assert.equal(ig.location.from, saved.date)
	assert.equal(ig.unsaved_index, undefined)
	assert.equal(ig.getSaveComment(saved.date), 'first pick')
	var index = (await file.loadIndex(dir))[dir]
	assert.deepEqual(index.data.order, ig.data.order)
	assert.equal(index.images[ig.data.order[0]].path, './one.jpg')
})

test('Save keeps the filename in the progress details', async function(t){
	var ig = photoIndex(tempDir(t))
	load('features/filesystem').FileSystemWriterUI.setup(ig)
	var error = new Error('Cannot write "<image>" [1].json')
	ig.saveIndex = function(){ return Promise.reject(error) }
	var warning = new Promise(function(resolve){ ig.showProgress = resolve })
	ig.saveIndexHere()
	var [name, detail] = await warning
	assert.equal(name, 'Error')
	assert.ok(detail.includes(error.message))
})

test('checking the index reports a failed save once and still rejects', async function(t){
	var dir = tempDir(t)
	var ig = photoIndex(dir)
	fs.writeFileSync(dir +'/one.jpg', 'photo')
	ig.images[ig.data.order[0]].preview = {1080: 'missing.jpg'}
	ig.markChanged('none')
	fs.writeFileSync(dir +'/.ImageGrid', 'blocked')

	var warnings = []
	ig.showProgress = function(message){ warnings.push(message) }
	load('features/filesystem').FileSystemLoaderUI.setup(ig)
	// Like the menu, ignore the return value. Observe the action via its handler.
	var checked = new Promise(function(resolve){
		ig.one('checkIndex', function(result){ resolve(result) }) })
	ig.checkIndex()
	await assert.rejects(checked, /\.ImageGrid/)
	assert.ok(ig.changes)
	assert.equal(warnings.length, 1)
	assert.equal(warnings[0][0], 'Error')
	assert.match(warnings[0][1], /\.ImageGrid/)
})
