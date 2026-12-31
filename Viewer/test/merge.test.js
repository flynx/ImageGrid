const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
// Use the package version without running the Electron build to generate version.js.
load.define('version', [], () => ({version: require('../package.json').version}))
const {Data} = load('imagegrid/data')
const {Images} = load('imagegrid/images')
const {merge} = load('features/base')

// Two cards can have identical file names and sequence numbers.
function card(dir, ...names){
	const images = Images.fromArray(names.map(name => dir + '/' + name), dir)
	return {images, data: Data.fromArray(images.keys())}
}

test('marks, bookmarks and tags follow the incoming photo after a GID conflict', () => {
	const a = card('left', 'IMG_0001.jpg')
	const b = card('right', 'IMG_0001.jpg')
	const gid = a.data.current
	assert.equal(b.data.current, gid)
	a.data.tag('portrait', gid)
	b.data.tag(['landscape', 'marked', 'bookmark'], gid)

	const {conflicts} = merge(a, b)
	const other = conflicts[1][gid]
	assert.notEqual(other, gid)
	const saved = Data.fromJSON(a.data.json())
	assert.deepEqual(saved.order, [gid, other])
	assert.deepEqual(saved.getTags(gid), ['portrait'])
	assert.deepEqual(saved.getTags(other).sort(), ['bookmark', 'landscape', 'marked'])
})

test('merging several cards keeps the source indexes reusable', () => {
	const a = card('left', 'IMG_0001.jpg')
	const b = card('middle', 'IMG_0001.jpg')
	const c = card('right', 'IMG_0001.jpg')
	const gid = a.data.current
	const before = [b, c].map(index => [index.data.json(), index.images.json()])
	const {conflicts} = merge(a, b, c)
	const ids = [gid, conflicts[1][gid], conflicts[2][gid]]
	assert.equal(new Set(ids).size, 3)
	assert.deepEqual(a.data.getImages(), ids)
	assert.deepEqual(ids.map(id => a.images[id].base_path), ['left', 'middle', 'right'])
	assert.deepEqual(ids.map(id => a.images[id].id), ids)
	assert.deepEqual([b, c].map(index => [index.data.json(), index.images.json()]), before)
})

test('a hidden conflict changes only the hidden GID in the global order', () => {
	const a = card('left', 'IMG_0001.jpg')
	const b = card('right', 'IMG_0001.jpg', 'IMG_0002.jpg')
	const [hidden, visible] = b.data.order
	b.data.tag('marked', hidden)
	b.data = b.data.crop([visible])

	const {conflicts} = merge(a, b)
	const other = conflicts[1][hidden]
	assert.deepEqual(a.data.order, [hidden, other, visible])
	assert.deepEqual(a.data.getImages(), [hidden, visible])
	assert.deepEqual(a.data.tags.values('marked'), [other])
})

test('joining a taller index keeps focus and aligns the base ribbons', () => {
	const a = card('left', 'A.jpg', 'B.jpg')
	const b = card('right', 'C.jpg', 'D.jpg')
	const [first, second] = a.data.order
	const [top, bottom] = b.data.order
	b.data.shiftImageUp(top)
	const {conflicts} = merge(a, b)
	assert.equal(conflicts, undefined)
	assert.equal(a.data.current, first)
	assert.deepEqual(a.data.getImages('first'), [top])
	assert.deepEqual(a.data.getImages(a.data.base), [first, second, bottom])
})

test('array joins resolve the same GID separately for each input', () => {
	const a = Data.fromArray(['photo'])
	const b = Data.fromArray(['photo']).tag('second')
	const c = Data.fromArray(['photo']).tag('third')
	a.join('top', [b, c])
	const [first, second, third] = a.order
	assert.deepEqual(a.getTags(first), [])
	assert.deepEqual(a.getTags(second), ['second'])
	assert.deepEqual(a.getTags(third), ['third'])
	assert.deepEqual(b.getTags('photo'), ['second'])
	assert.deepEqual(c.getTags('photo'), ['third'])
})

test('a collapsed group and its hidden members can both have conflicts', () => {
	const a = Data.fromArray(['cover', 'photo'])
	const b = Data.fromJSON({
		version: '3.1',
		order: ['cover', 'photo', 'detail'],
		ribbon_order: ['r'],
		ribbons: {r: ['cover']},
		groups: {cover: ['photo', 'detail']},
	})
	b.tag('marked', 'photo')
	a.join(b)
	const {cover, photo} = a.deconfliction
	assert.deepEqual(a.getImages(), ['cover', 'photo', cover])
	assert.deepEqual(a.tags.values('marked'), [photo])
	a.expandGroup(cover)
	assert.deepEqual(a.getImages(), ['cover', 'photo', photo, 'detail'])
})

test('a later merge does not reuse an earlier conflict map', () => {
	const a = card('left', 'A.jpg')
	a.data.join(a.data.clone())
	assert.ok(a.data.deconfliction)
	const b = card('right', 'B.jpg')
	const {conflicts} = merge(a, b)
	assert.equal(conflicts, undefined)
	assert.equal(a.data.deconfliction, undefined)
})

test('editing a merged view does not change nested records on either incoming photo', () => {
	const a = card('first', 'same.jpg')
	const b = card('second', 'same.jpg', 'unique.jpg')
	for(const gid of b.data.order){
		b.images[gid].preview = {'400': 'small.jpg'}
		b.images[gid].metadata = {keywords: ['original']}
	}
	const before = b.images.json()
	merge(a, b)
	for(const gid of a.data.order.slice(1)){
		a.images[gid].preview['400'] = 'edited.jpg'
		a.images[gid].metadata.keywords.push('merged')
		a.images[gid].name = 'copy'
	}
	assert.deepEqual(b.images.json(), before)
})
