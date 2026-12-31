const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
const {Data} = load('imagegrid/data')
const formats = load('imagegrid/formats')

test('a newer or unknown format cannot be silently rewritten as 3.1', () => {
	for(const version of ['2.4', '3.2', '3.10', '9.0', '10.0', 'future']){
		const source = {version, order: ['A', 'B']}
		assert.throws(() => Data.fromJSON(source), /Unsupported ImageGrid data version/)
		assert.equal(source.version, version)
	}
})

test('Gen3 2.1 to 2.3 use the 2.0 ribbon converter once', () => {
	for(const version of ['2.1','2.2','2.3']){
		const source = {version, current:'b', order:['a','b'], ribbons:[['a'],['b']], base:1}
		const converted = formats.updateData(source)
		assert.equal(converted.version, '3.1')
		assert.equal(converted.base, converted.ribbon_order[1])
		assert.deepEqual(converted.ribbon_order.map(k => converted.ribbons[k]), source.ribbons)
		assert.deepEqual(formats.updateData(converted), converted)
		assert.equal(source.version, version)
	}
})

test('bookmark conversion rejects unrecognized layouts without discarding fields', () => {
	assert.deepEqual(formats.normalizeBookmarks([[],{}]), [[],{}])
	assert.deepEqual(formats.normalizeBookmarks([null,null]), [[],{}])
	assert.deepEqual(formats.normalizeBookmarks([['a']]), [['a'],{}])
	for(const value of [null, {}, ['a', {}], [['a'], 1], [['a'], []], [['a'], {}, 'extra']]){
		assert.throws(() => formats.normalizeBookmarks(value), /Unsupported ImageGrid bookmark format/)
	}
})

test('legacy image records are sorted by creation time and keep their selection', () => {
	const source = {version: '1.0', position: 'A', ribbons: [{A:{ctime:2}, B:{ctime:1}}]}
	const data = Data.fromJSON(source)
	assert.deepEqual(data.order, ['B','A'])
	assert.equal(data.current, 'A')
	assert.equal(data.images.B.ctime, 1)
	assert.equal(source.version, '1.0')
})

test('the original Gen1 sample converts without dropping records or changing focus', () => {
	const file = path.resolve(__dirname, '../../legacy/ui (gen1)/images.js')
	const sample = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^[^{]*/, ''))
	const data = Data.fromJSON(sample)
	assert.equal(data.order.length, 147)
	assert.equal(data.current, sample.position)
	assert.deepEqual(Object.keys(data.images).sort(), data.order.slice().sort())
	assert.deepEqual(Data.fromJSON(data.json()).json(), data.json())
})

test('Gen2 numeric ribbons retain their base and selected image', () => {
	const source = {version: '2.0', order: ['a','b'], ribbons: [['a'],['b']], base:1, current:'b'}
	const data = Data.fromJSON(source)
	assert.equal(data.ribbon_order.length, 2)
	assert.equal(data.base, data.ribbon_order[1])
	assert.equal(data.current, 'b')
	assert.deepEqual(Data.fromJSON(data.json()).json(), data.json())
})

test('v3.0 tags, the historical varsion spelling and unversioned image lists load', () => {
	const source = {version:'3.0', order:['A'], ribbons:{r:['A']}, ribbon_order:['r'], tags:{star:['A']}}
	const data = Data.fromJSON(source)
	assert.deepEqual(data.getTags('A'), ['star'])
	assert.deepEqual(source.tags, {star:['A']})
	const saved = data.json()
	const old = {...saved, varsion:saved.version}
	delete old.version
	assert.deepEqual(Data.fromJSON(old).json(),saved)
	assert.deepEqual(Data.fromJSON({order:['A']}).getImages(), ['A'])
})
