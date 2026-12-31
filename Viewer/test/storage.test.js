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
load('features/history')
load('features/recover')
load('features/tags')
load('features/filesystem')
const {ImageGridFeatures} = load('features/core')

async function tempDir(t){
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'imagegrid-'))
	t.after(() => fs.rm(dir, {recursive: true, force: true}))
	return dir.replaceAll('\\', '/')
}

function grid(dir, ...features){
	const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'changes', 'tags', ...features, '-ui'])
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

async function saveParts(dir, files){
	await fs.mkdir(dir, {recursive: true})
	for(const [name, data] of Object.entries(files)){
		await fs.writeFile(path.join(dir, name), data)
	}
}

const base = date + '-images.json'
const update = '20260102000000-images-diff.json'
const last = '20260103000000-images-diff.json'

for(const broken of [base, update, last]){
	test('a damaged ' + broken + ' aborts the entire nested load with its path', async t => {
		const dir = await tempDir(t)
		await saveParts(dir + '/left/.ImageGrid', {[base]: '{"a":1}'})
		await saveParts(dir + '/right/.ImageGrid', {
			[base]: '{"b":1}', [update]: '{"b":2}', [last]: '{"b":3}', [broken]: '{',
		})
		const ig = grid(dir)
		const original = ig.data.json()
		await assert.rejects(ig.loadLocation(dir), err => {
			assert.ok(err instanceof SyntaxError)
			assert.equal(path.basename(err.path), broken)
			assert.ok(err.message.includes(broken))
			return true
		})
		assert.deepEqual(ig.data.json(), original)
		assert.equal(ig.changes, true)
	})
}

test('open a historical snapshot before the bad delta and replay valid diffs in order', async t => {
	const dir = await tempDir(t) + '/[holiday] shoot'
	const index = dir + '/.ImageGrid'
	await saveParts(index, {[base]: '{"a":1}', [update]: '{"b":2}', [last]: '{'})
	const data = await file.loadIndex(dir, null, '20260102000000')
	assert.deepEqual(data[dir].images, {a:1, b:2})
	await fs.writeFile(index + '/' + last, '{"a":3}')
	assert.deepEqual((await file.loadIndex(dir))[dir].images, {a:3, b:2})
	assert.equal(Object.keys(await file.loadSaveHistoryList(index)).length, 3)
})

test('history distinguishes legacy saves and millisecond edits in the same second', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	const {formatSaveDate} = load('features/filesystem')
	const dates = ['20260606112233', '20260606112233040', '20260606112233070', '20260606112234']
	const states = dates.map((stamp, i) => ({
		images: {a:{orientation: i * 90}},
		tags: {tags:{[stamp]: ['a']}},
	}))
	for(const [i, stamp] of dates.entries()){
		const {images, tags} = states[i]
		await file.writeIndex({[i ? 'images-diff' : 'images']: images, tags}, index, stamp)
	}
	const history = Object.keys(await file.loadSaveHistoryList(index)).sort()
	assert.deepEqual(history, dates)
	assert.deepEqual(history.map(formatSaveDate), [
		'2026-06-06 11:22:33', '2026-06-06 11:22:33.040',
		'2026-06-06 11:22:33.070', '2026-06-06 11:22:34',
	])
	assert.equal(formatSaveDate('20240229010101000'), '2024-02-29 01:01:01.000')
	for(const [i, stamp] of dates.entries()){
		assert.deepEqual((await file.loadIndex(dir, null, stamp))[dir], states[i])
	}
	assert.deepEqual((await file.loadIndex(dir))[dir], states.at(-1))
})

test('empty directories and inaccessible index files cannot replace the active index', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	await fs.mkdir(index)
	const ig = grid(dir)
	const original = ig.data.json()
	await assert.rejects(ig.loadIndex(dir), /No usable index/)
	await fs.mkdir(index + '/' + base)
	await assert.rejects(ig.loadIndex(dir), {code: 'EISDIR'})
	assert.deepEqual(ig.data.json(), original)
})

test('a later file failing to publish rolls back only this save and permits retry', async t => {
	const dir = await tempDir(t)
	const old = {images:{a:1}, tags:{a:['favorite']}}
	const next = {images:{a:2}, tags:{a:['changed']}}
	await file.writeIndex(old, dir, date)
	const fse = require('fs-extra')
	const move = fse.move
	let count = 0
	const failure = t.mock.method(fse, 'move', async (...args) => {
		if(++count == 2){
			throw Object.assign(Error('no space left'), {code:'ENOSPC'})
		}
		return move(...args)
	})
	const logger = grid(dir).logger
	await assert.rejects(file.writeIndex(next, dir, '20260102000000', null, logger), {code:'ENOSPC'})
	assert.ok(!logger.events.includes('done'))
	assert.ok(!logger.events.includes('written'))
	assert.deepEqual((await file.loadIndex(dir, false))[dir], old)
	failure.mock.restore()
	await file.writeIndex(next, dir, '20260102000000')
	assert.deepEqual((await file.loadIndex(dir, false))[dir], next)
	assert.deepEqual((await file.loadIndex(dir, false, date))[dir], old)
})

test('interrupted publication is reported, and a complete earlier save still opens', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	const old = {images:{a:1}, tags:{a:['favorite']}}
	await file.writeIndex(old, index, date)
	await fs.mkdir(index + '/.saving-20260102000000')
	await fs.writeFile(index + '/20260102000000-images.json', '{"a":2}')
	await assert.rejects(file.loadIndex(dir), /Unfinished save 20260102000000/)
	assert.ok((await file.loadSaveHistoryList(index))[date])
	assert.deepEqual((await file.loadIndex(dir, null, date))[dir], old)
})

test('an explicit duplicate timestamp never overwrites an earlier save', async t => {
	const dir = await tempDir(t)
	await file.writeIndex({images:{a:1}}, dir, date)
	await assert.rejects(file.writeIndex({images:{a:2}}, dir, date), {code:'EEXIST'})
	assert.deepEqual((await file.loadIndex(dir, false))[dir].images, {a:1})
})

test('editing the same section again during a save leaves the later edit dirty', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	ig.data.tag('first', gid)
	const saving = ig.saveIndex()
	ig.data.tag('second', gid)
	ig.markChanged('tags')
	assert.equal((await saving).stale, true)
	assert.ok(ig.changes)
	assert.equal((await file.loadIndex(dir))[dir].tags.tags.second, undefined)
	await ig.saveIndex()
	assert.equal(ig.changes, false)
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.second, [gid])
})

test('out-of-order saves in the same millisecond preserve history and latest content', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const original = file.writeIndex
	const gate = Promise.withResolvers()
	const clock = Date.now()
	t.mock.method(Date, 'now', () => clock)
	let first = true
	t.mock.method(file, 'writeIndex', async (...args) => {
		if(first){
			first = false
			await gate.promise
		}
		return original(...args)
	})
	const earlier = ig.saveIndex()
	ig.data.tag('later', ig.data.current)
	ig.markChanged('tags')
	const latest = await ig.saveIndex()
	gate.resolve()
	const old = await earlier
	assert.ok(old.date < latest.date)
	assert.equal(ig.location.from, latest.date)
	assert.equal(ig.changes, false)
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.later, [ig.data.current])
	assert.equal((await file.loadIndex(dir, null, old.date))[dir].tags.tags.later, undefined)
})

test('a late background index cannot save a stale linked state over a foreground edit', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const context = ig.link()
	const gate = Promise.withResolvers()
	context.makePreviews = () => gate.promise
	context.saveIndex = () => assert.fail('obsolete background save')
	const make = load('features/sharp').Sharp.actions.makeIndex.func
	const task = make.call(ig, {metadata: false})
	ig.markChanged('tags')
	gate.resolve()
	await task
	assert.ok(ig.changes)
	assert.deepEqual(await fs.readdir(dir), [])
})

test('orphan image deltas are not silently loaded as a complete index', async t => {
	const dir = await tempDir(t)
	await saveParts(dir + '/.ImageGrid', {[update]: '{"a":1}'})
	await assert.rejects(file.loadIndex(dir), /Missing base snapshot.*images-diff\.json/)
})

test('a late load failure restores the dirty session, including unsaved tags', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	ig.data.tag('pending', gid)
	const before = ig.data.json()
	await assert.rejects(ig.loadOrRecover({data:{version:'3.1', ribbons:{}}}), err => err === 'recovered')
	assert.deepEqual(ig.data.json(), before)
	assert.equal(ig.location.path, dir)
	assert.equal(ig.changes, true)
})

test('failed recovery preserves both errors and does not retry indefinitely', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	ig.location.load = 'loadIndex'
	ig.markChanged('none')
	await assert.rejects(ig.loadOrRecover({data:{version:'3.1', ribbons:{}}}), err => {
		assert.equal(err.errors?.length, 2)
		assert.match(err.message, /No usable index/)
		return true
	})
	assert.equal(ig.__recover, undefined)
})

test('history and new edits stop at the first partly published revision', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	await file.writeIndex({images:{a:1}}, index, date)
	await file.writeIndex({images:{a:2}}, index, '20260102000000')
	await file.writeIndex({'images-diff':{b:3}}, index, '20260103000000')
	await fs.mkdir(index + '/.saving-20260102000000')
	const before = await fs.readdir(index)
	assert.deepEqual(Object.keys(await file.loadSaveHistoryList(index)), [date])
	const ig = grid(dir)
	await assert.rejects(ig.saveIndex(), /Unfinished save 20260102000000/)
	assert.ok(ig.changes)
	assert.deepEqual(await fs.readdir(index), before)
	await ig.saveIndex(dir + '/recovered')
	assert.deepEqual((await file.loadIndex(dir + '/recovered'))[dir + '/recovered'].data.order,
		ig.data.order)
})

test('abandoned staging files alone do not invalidate published edits', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	await file.writeIndex({images:{a:1}}, index, date)
	await fs.mkdir(index + '/.saving-20260102000000')
	await fs.writeFile(index + '/.saving-20260102000000/0', '{')
	await file.writeIndex({images:{a:3}}, index, '20260103000000')
	assert.equal((await file.loadIndex(dir))[dir].images.a, 3)
	assert.deepEqual(Object.keys(await file.loadSaveHistoryList(index)).sort(),
		[date, '20260103000000'])
})

test('running out of space during staging keeps the old save and unsaved edits', async t => {
	const dir = await tempDir(t)
	const index = dir + '/.ImageGrid'
	const ig = grid(dir)
	await ig.saveIndex()
	const before = await fs.readdir(index)
	const gid = ig.data.current
	ig.data.tag('later', gid)
	ig.markChanged('all')
	const fse = require('fs-extra')
	const write = fse.writeFile
	const failure = t.mock.method(fse, 'writeFile', async (file, ...args) => {
		if(path.basename(file) == '1'){
			await write(file, '{')
			throw Object.assign(Error('no space left'), {code:'ENOSPC'})
		}
		return write(file, ...args)
	})
	await assert.rejects(ig.saveIndex(), {code:'ENOSPC'})
	assert.ok(ig.changes)
	assert.deepEqual(await fs.readdir(index), before)
	assert.equal((await file.loadIndex(dir))[dir].tags?.tags?.later, undefined)
	failure.mock.restore()
	await ig.saveIndex()
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.later, [gid])
})

test('a fresh folder scan cannot supersede a saved selection', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	await fs.writeFile(dir + '/one.jpg', 'fixture')
	await ig.saveIndex()
	const before = await fs.readdir(dir + '/.ImageGrid')
	await ig.loadImages(dir)
	await assert.rejects(ig.saveIndex(), /Load index/)
	assert.ok(ig.changes)
	assert.deepEqual(await fs.readdir(dir + '/.ImageGrid'), before)
})

test('editing during the first folder save still permits a second save', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	await fs.writeFile(dir + '/one.jpg', 'fixture')
	await ig.loadImages(dir)
	const saving = ig.saveIndex()
	ig.data.tag('later', ig.data.current)
	ig.markChanged('tags')
	assert.ok((await saving).stale)
	assert.ok(ig.changes)
	await ig.saveIndex()
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.later, [ig.data.current])
})

test('a clock rollback cannot make an earlier edit look like a successful new save', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	await ig.saveIndex()
	ig.data.tag('later', ig.data.current)
	ig.markChanged('tags')
	const old = await fs.readdir(dir + '/.ImageGrid')
	const clock = t.mock.method(file, 'saveTimestamp', () => '20000101000000000')
	await assert.rejects(ig.saveIndex(), /clock/)
	assert.ok(ig.changes)
	assert.deepEqual(await fs.readdir(dir + '/.ImageGrid'), old)
	clock.mock.restore()
	await ig.saveIndex()
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.later, [ig.data.current])
})

test('old undated snapshots are only read as a fallback for the same section', async t => {
	const dir = await tempDir(t)
	await saveParts(dir + '/.ImageGrid', {
		'images.json':'{', [base]:'{"a":1}', 'tags.json':'{"a":["pick"]}',
	})
	assert.deepEqual((await file.loadIndex(dir))[dir], {images:{a:1}, tags:{a:['pick']}})
})

test('a broken section cannot silently drop images or rebuild the edit from filenames', async t => {
	for(const [name, value] of [[update, 'null'], [update, '[]'], [base, 'false'], [date + '-data.json', 'null']]){
		const dir = await tempDir(t)
		await saveParts(dir + '/.ImageGrid', {[base]:'{"a":1}', [name]:value})
		await assert.rejects(file.loadIndex(dir), err => {
			assert.ok(err.message.includes(name))
			return true
		})
	}
})

test('an images-only snapshot does not turn its format version into a photo', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	await file.writeIndex({images:ig.images.json()}, dir + '/.ImageGrid', date)
	await ig.loadIndex(dir)
	assert.deepEqual(ig.data.order, [gid])
})

test('legacy archives survive a full disk save and a second independent load', async t => {
	const sample = JSON.parse((await fs.readFile(path.resolve(__dirname,
		'../../legacy/ui (gen1)/images.js'), 'utf8')).replace(/^[^{]*/, ''))
	const images = {a:{id:'a', path:'a.jpg'}, b:{id:'b', path:'b.jpg'}, c:{id:'c', path:'c.jpg'}}
	const grouped = {version:'3.0', order:['c','b','a'], current:'c', base:'r',
		ribbons:{r:['c']}, ribbon_order:['r'], groups:{c:['b','a']}, tags:{pick:['b']}}
	for(const [name, data] of Object.entries({
		original:sample, one:{...sample,version:'1.0'},
		two:{version:'2.0', order:['a','b','c'], current:'b', ribbons:[['a'],['b','c']], base:1, tags:{pick:['b']}},
		three:grouped, typo:{...grouped,version:undefined,varsion:'3.1',tags:{tags:grouped.tags}},
		current:{...grouped,version:'3.1',tags:{tags:grouped.tags}},
	})){
		const root = await tempDir(t)
		const src = root+'/source', dest = root+'/copy'
		const parts = {data}
		if(data.order){ parts.images = images }
		await file.writeIndex(parts,src+'/.ImageGrid',date)
		const first = grid(src)
		await first.loadIndex(src)
		assert.equal(first.images.keys().length,data.order ? 3 : 147,name)
		assert.equal(first.current,data.current || data.position,name)
		if(data.order){ assert.deepEqual(first.data.tags.values('pick'),['b'],name) }
		const expected = first.data.json()
		first.markChanged('all')
		await first.saveIndex(dest)
		const second = grid(dest)
		await second.loadIndex(dest)
		assert.deepEqual(second.data.json(),expected,name)
		assert.deepEqual(second.images.keys().sort(),first.images.keys().sort(),name)
		if(data.groups){
			second.data.expandGroup('c')
			assert.deepEqual(second.data.getImages(),['b','a'],name) }
		assert.deepEqual((await file.loadIndex(src))[src].data,JSON.parse(JSON.stringify(data)),name)
	}
})

function bookmarkFixture(version, note){
	return {
		data:{version, current:'a', ribbons:[['a'],['b']], order:['a','b'], image_file:null},
		images:{a:{id:'a', path:'a.jpg'}, b:{id:'b', path:'b.jpg'}},
		marked:['a'],
		bookmarked:[['b'], {b:{note}, other:{nested:[1,false,null]}}],
	}
}

for(const version of ['2.1','2.2','2.3']){
	test('Gen3 '+ version +' preserves bookmarks, marks and focus across a disk round trip', async t => {
		const dir = await tempDir(t)
		const src = dir+'/src', copy = dir+'/copy'
		const parts = bookmarkFixture(version,'private')
		if(version != '2.1'){ parts.current = 'b' }
		await file.writeIndex(parts,src+'/.ImageGrid',date)
		const ig = grid(src)
		await ig.loadIndex(src)
		await ig.saveIndex(copy)
		const restored = grid(copy)
		await restored.loadIndex(copy)
		assert.equal(restored.current, parts.current || 'a')
		assert.deepEqual(restored.data.ribbon_order.map(r => restored.data.getImages(r)), parts.data.ribbons)
		assert.deepEqual(restored.data.tags.values('marked'), parts.marked)
		assert.deepEqual(restored.data.tags.values('bookmark'), parts.bookmarked[0])
		const saved = (await file.loadIndex(copy))[copy]
		assert.equal(saved.data.version,'3.1')
		assert.deepEqual(saved.bookmarked,parts.bookmarked)
		assert.deepEqual((await file.loadIndex(src))[src],parts)
	})
}

test('a recovery copy includes unopened collections even without a history date', async t => {
	load('features/collections')
	const dir = await tempDir(t)
	const index = dir+'/src/.ImageGrid'
	const local = [['a'], {a:{note:'inner'}}]
	const parts = bookmarkFixture('2.3','outer')
	await file.writeIndex({...parts, collections:{c:{title:'Client',count:2}},
		'collections/c/data':parts.data, 'collections/c/bookmarked':local},index,date)
	const ig = grid(dir,'collections')
	await ig.loadIndex(dir+'/src')
	assert.equal(ig.collections.Client.data,undefined)
	await ig.saveIndex(dir+'/copy')
	const fresh = grid(dir,'collections')
	await fresh.loadIndex(dir+'/copy')
	await fresh.collectionPathLoader('Client',fresh.collections.Client)
	assert.deepEqual(fresh.collections.Client.data.order,parts.data.order)
	const nested = dir+'/copy/.ImageGrid/collections/c'
	assert.deepEqual((await file.loadIndex(nested,false))[nested].bookmarked,local)
})

test('history and unsaved recovery keep bookmark metadata with their own revision', async t => {
	load('features/collections')
	const dir = await tempDir(t)
	const index = dir+'/.ImageGrid'
	const next = '20260102000000'
	const before = bookmarkFixture('2.3','old')
	const local = [['a'], {a:{note:'local'}}]
	await file.writeIndex({...before, collections:{c:{title:'Client',count:2}},
		'collections/c/data':before.data, 'collections/c/bookmarked':local},index,date)
	const recent = bookmarkFixture('2.3','new')
	await file.writeIndex({bookmarked:recent.bookmarked,
		'collections/c/bookmarked':[['b'], {b:{note:'changed'}}]},index,next)
	const ig = grid(dir,'collections')
	await ig.loadIndex(dir,date)
	ig.location.historic = true
	await ig.saveIndex()
	assert.deepEqual((await file.loadIndex(dir))[dir].bookmarked,before.bookmarked)
	const nested = index+'/collections/c'
	assert.deepEqual((await file.loadIndex(nested,false))[nested].bookmarked,local)
	const snapshot = ig.json('full')
	await ig.loadIndex(dir,next)
	assert.deepEqual(ig.prepareIndexForWrite(null,true).index.bookmarked,recent.bookmarked)
	ig.load(snapshot)
	const restored = ig.prepareIndexForWrite(null,true).index
	assert.deepEqual(restored.bookmarked,before.bookmarked)
	assert.deepEqual(restored['collections/c/bookmarked'],local)
	assert.ok(!('bookmark_metadata' in restored['collections/c/metadata']))
})

test('private bookmark payloads stay out of current-view exports, other archives and merges', async t => {
	const dir = await tempDir(t)
	const src = dir+'/cards/A', other = dir+'/cards/B'
	const parts = bookmarkFixture('2.3','private')
	await file.writeIndex(parts,src+'/.ImageGrid',date)
	await file.writeIndex({...parts,bookmarked:[[],{}]},other+'/.ImageGrid',date)
	for(const root of [src,other]){
		for(const id of ['a','b']){ await fs.writeFile(root+'/'+id+'.jpg',root+id) }
	}
	const ig = grid(src,'crop')
	await ig.loadIndex(src)
	ig.crop(['a'])
	await ig.exportIndex({path:dir+'/client'})
	assert.deepEqual((await file.loadIndex(dir+'/client'))[dir+'/client'].bookmarked,[[],{}])
	ig.uncrop()
	assert.deepEqual(ig.prepareIndexForWrite(null,true).index.bookmarked,parts.bookmarked)
	await ig.loadIndex(other)
	assert.deepEqual(ig.prepareIndexForWrite(null,true).index.bookmarked,[[],{}])
	await ig.loadIndex(dir+'/cards')
	assert.equal(ig.data.order.length,4)
	assert.ok(!JSON.stringify(ig.json('full')).includes('private'))
	await ig.exportIndex({path:dir+'/merged'})
	const merged = (await file.loadIndex(dir+'/merged'))[dir+'/merged']
	assert.deepEqual(merged.bookmarked,[['b'],{}])
	assert.ok(!JSON.stringify(merged).includes('private'))
})

for(const mode of ['explicit index directory', 'relative archive path']){
	test('save to the same archive after opening by ' + mode, async t => {
		const dir = await tempDir(t)
		const ig = grid(dir)
		await ig.saveIndex()
		const reopened = grid(dir)
		const input = mode.startsWith('explicit') ? dir + '/.ImageGrid' : path.relative(process.cwd(), dir)
		await reopened.loadIndex(input)
		const gid = reopened.data.current
		reopened.data.tag('after', gid)
		reopened.markChanged('tags')
		await reopened.saveIndex()
		assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.after, [gid])
		assert.equal(path.resolve(reopened.location.loaded[0]), path.resolve(dir))
		await assert.rejects(fs.access(dir + '/.ImageGrid/.ImageGrid'), {code:'ENOENT'})
	})
}

test('first save after a relative folder import stays beside the original', async t => {
	const dir = await tempDir(t)
	await fs.writeFile(dir + '/one.jpg', 'unchanged')
	const ig = grid(dir)
	await ig.loadImages(path.relative(process.cwd(), dir))
	await ig.saveIndex()
	assert.equal((await file.loadIndex(dir))[dir].data.order.length, 1)
	assert.equal(await fs.readFile(dir + '/one.jpg', 'utf8'), 'unchanged')
})

test('late EXIF after Save stays clean and joins the next successful snapshot', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	const sharp = require('sharp')
	const photo = dir + '/one.jpg'
	await sharp({create:{width:40,height:30,channels:3,background:'red'}})
		.withMetadata({orientation:6}).jpeg().toFile(photo)
	const cache = load('features/sharp').Sharp.actions.cacheMetadata.func
	const original = sharp.prototype.metadata
	const gate = Promise.withResolvers()
	const reads = t.mock.method(sharp.prototype, 'metadata', async function(){
		await gate.promise
		return original.call(this)
	})
	const start = () => cache.call(ig, 'sync', gid)
	const jobs = [start(), start(), start()]
	ig.data.tag('pick', gid)
	ig.markChanged('tags')
	await ig.saveIndex()
	gate.resolve()
	await Promise.all(jobs)
	assert.equal(ig.changes, false)
	assert.equal(reads.mock.callCount(), 1)
	assert.equal(ig.images[gid].orientation, 90)
	const fail = t.mock.method(file, 'writeIndex', async () => { throw Error('disk full') })
	await assert.rejects(ig.saveIndex(), /disk full/)
	fail.mock.restore()
	ig.data.tag('later', gid)
	ig.markChanged('tags')
	const next = await ig.saveIndex()
	assert.equal(next.index['images-diff'][gid].orientation, 90)
	const loaded = (await file.loadIndex(dir))[dir]
	assert.equal(loaded.images[gid].metadata.ImageGridMetadata, 'partial')
	assert.deepEqual(loaded.tags.tags.pick, [gid])
	assert.deepEqual(loaded.tags.tags.later, [gid])
	assert.ok(!(await ig.saveIndex()).index['images-diff'])
})

test('EXIF during Save cannot hide a later comment or overwrite richer metadata', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	const img = ig.images[gid]
	const sharp = require('sharp')
	const cache = load('features/sharp').Sharp.actions.cacheMetadata.func
	const gate = Promise.withResolvers()
	t.mock.method(sharp.prototype, 'metadata', () => gate.promise)
	const job = cache.call(ig, 'sync', gid)
	const saving = ig.saveIndex()
	img.comment = 'Keep me'
	img.orientation = 180
	img.metadata = {ImageGridMetadata:'full', rating:5}
	ig.markChanged('images', [gid])
	gate.resolve({orientation:6})
	await job
	assert.equal((await saving).stale, true)
	assert.ok(ig.changes)
	await ig.saveIndex()
	const saved = (await file.loadIndex(dir))[dir].images[gid]
	assert.equal(saved.comment, 'Keep me')
	assert.equal(saved.orientation, 180)
	assert.deepEqual(saved.metadata, {ImageGridMetadata:'full', rating:5})
})

test('edits made by a saved listener belong to the next snapshot', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir, 'lifecycle')
	const gid = ig.data.current
	ig.one('saved', () => {
		ig.images[gid].comment = 'After the write'
		ig.markChanged('images', [gid])
	})
	await ig.saveIndex()
	assert.equal(ig.images[gid].comment, 'After the write')
	assert.ok(ig.changes)
	await ig.saveIndex()
	assert.equal(ig.changes, false)
	assert.equal((await file.loadIndex(dir))[dir].images[gid].comment, 'After the write')
})

test('a recovery snapshot is self-contained and cannot redirect the next Save', async t => {
	const dir = await tempDir(t)
	const dest = await tempDir(t)
	const ig = grid(dir)
	await ig.saveIndex()
	const before = ig.location.from
	const gid = ig.data.current
	ig.data.tag('recover', gid)
	ig.markChanged('tags')
	await ig.saveIndex(dest)
	assert.equal(ig.location.from, before)
	assert.ok(ig.changes)
	const recovered = (await file.loadIndex(dest))[dest]
	assert.deepEqual(recovered.data.order, [gid])
	assert.deepEqual(recovered.tags.tags.recover, [gid])
	await assert.rejects(ig.saveIndex(dest), /already exists/)
	await ig.saveIndex()
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.recover, [gid])
	assert.equal(ig.changes, false)
})

test('saving a recovery copy before a first local Save keeps the source active', async t => {
	const dir = await tempDir(t)
	const dest = await tempDir(t)
	const ig = grid(dir)
	await fs.writeFile(dir + '/one.jpg', 'fixture')
	await ig.loadImages(dir)
	await ig.saveIndex(dest)
	const entries = await fs.readdir(dest + '/.ImageGrid')
	ig.data.tag('local', ig.current)
	ig.markChanged('tags')
	await ig.saveIndex()
	assert.deepEqual(await fs.readdir(dest + '/.ImageGrid'), entries)
	assert.deepEqual((await file.loadIndex(dir))[dir].tags.tags.local, [ig.current])
})
