const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
const file = load('imagegrid/file')

test('migrate legacy sort deltas without changing the source maps or their revision IDs', async t => {
	const dir = (await fs.mkdtemp(path.join(os.tmpdir(), 'ig-orders-'))).replaceAll('\\', '/')
	t.after(() => fs.rm(dir, {recursive: true, force: true}))
	const source = dir + '/.ImageGrid/collections/one'
	const old = '20261231115959', next = old+'000', last = old+'001'
	const a = {Print:['B','A'], Manual:['A','B']}
	const b = {Print:['A','B']}
	const expected = {...a, ...b}
	assert.deepEqual(file.migrateSortMap([a,b]),expected)
	assert.deepEqual(a.Print,['B','A'])
	assert.deepEqual(file.migrateSortMap([expected]),expected)
	const title = JSON.parse('{"__proto__":["A"]}')
	assert.deepEqual(file.migrateSortMap([title]),title)
	for(const [stamp, part] of [[old,a],[next,b]]){
		await file.writeIndex({'sort_order-diff':part, 'sort_cache-diff':part},source,stamp)
	}
	await file.writeIndex({sort_order:{},sort_cache:{}},source,last)
	const names = await fs.readdir(source)
	for(const [stamp, order] of [[old,a],[next,expected],[last,{}]]){
		const revision = (await file.loadIndex(source,false,stamp))[source]
		assert.deepEqual(revision,{sort_order:order,sort_cache:order})
	}
	assert.deepEqual(await fs.readdir(source),names)
})

test('legacy numeric history selectors include earlier milliseconds and never round new IDs', async t => {
	const dir = (await fs.mkdtemp(path.join(os.tmpdir(), 'ig-dates-'))).replaceAll('\\', '/')
	t.after(() => fs.rm(dir, {recursive: true, force: true}))
	const dates = ['20261231115959', '20261231115959999', '20261231120000000']
	for(const stamp of dates){
		await file.writeIndex({current:stamp},dir,stamp)
	}
	assert.equal((await file.loadIndex(dir,false,20261231120000))[dir].current, dates[1])
	assert.equal((await file.loadIndex(dir,false,20261231115959))[dir].current, dates[0])
	await assert.rejects(file.loadIndex(dir,false,Number(dates[1])), /timestamp.*string/i)
	assert.deepEqual(dates.map(file.migrateSaveStamp),dates)
})
