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
	const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'changes', 'tags', '-ui'])
	ig.logger = {events: [], push(){return this}, emit(name){this.events.push(name)}}
	ig.images = Images.fromArray([dir + '/one.jpg'], dir)
	ig.data = Data.fromArray(ig.images.keys())
	ig.location.path = dir
	ig.markChanged('all')
	return ig
}

const sharp = require('sharp')

async function jpeg(filename, size){
	await sharp({create: {
		width: size, height: 100, channels: 3, background: '#605550',
	}}).jpeg().toFile(filename)
}

async function fixture(t){
	const dir = await tempDir(t)
	const ig = grid(dir)
	const gid = ig.data.current
	const target = dir + '/copy'
	const options = {path:target, 'export-mode':'copy best match'}
	await jpeg(dir + '/one.jpg', 1600)
	await jpeg(dir + '/small preview.jpg', 400)
	await jpeg(dir + '/large.jpg', 1200)
	ig.images[gid].preview = {'400px':'small preview.jpg', '1200px':'large.jpg'}
	return {dir, ig, gid, target, options}
}

async function exported(target, gid){
	const index = (await file.loadIndex(target))[target]
	assert.deepEqual(index.data.order, [gid])
	const image = index.images[gid]
	assert.equal(image.base_path, undefined)
	for(const name of [image.path, ...Object.values(image.preview || {})]){
		await fs.access(path.join(target, name))
	}
	return image
}

test('copy best match uses the largest preview within the limit, including an exact match', async t => {
	const {ig, gid, options, target} = await fixture(t)
	for(const [limit, width] of [[800,400],[1200,1200]]){
		const path = target + limit
		await ig.exportIndex({...options, path}, limit)
		const image = await exported(path, gid)
		assert.equal((await sharp(path + '/' + image.path).metadata()).width, width)
	}
	assert.equal(Object.keys(ig.images[gid].preview).length, 2)
})

test('an explicit preview-only export excludes the original and its aliases', async t => {
	const {ig, gid, options, target} = await fixture(t)
	ig.images[gid].preview['1600px'] = 'one.jpg'
	await ig.exportIndex(options, null, false)
	const image = await exported(target, gid)
	assert.equal((await sharp(target + '/' + image.path).metadata()).width, 1200)
	await assert.rejects(fs.access(target + '/one.jpg'), {code:'ENOENT'})
	await assert.rejects(ig.exportIndex({...options, path:target + '-tiny'}, 200, false), /No matching preview/)
	delete ig.images[gid].preview
	await assert.rejects(ig.exportIndex({...options, path:target + '-missing', 'include-original':false}), /No matching preview/)
})

test('default export preserves the original and all previews', async t => {
	const {ig, gid, dir, target} = await fixture(t)
	await ig.exportIndex(target)
	const image = await exported(target, gid)
	assert.equal(Object.keys(image.preview).length, 2)
	assert.deepEqual(await fs.readFile(target + '/' + image.path), await fs.readFile(dir + '/one.jpg'))
})

test('a hard link to the original does not qualify as a preview', async t => {
	const {ig, gid, dir, options} = await fixture(t)
	await fs.link(dir + '/one.jpg', dir + '/alias.jpg')
	ig.images[gid].preview = {'400px':'alias.jpg'}
	await assert.rejects(ig.exportIndex(options, 800, false), /No matching preview/)
})

test('a failed copy does not publish an index or displace existing work', async t => {
	const {ig, dir, target, options} = await fixture(t)
	await fs.mkdir(target)
	await fs.writeFile(target + '/notes', 'keep')
	await fs.unlink(dir + '/small preview.jpg')
	await assert.rejects(ig.exportIndex({...options, 'clean-target':true}, 800), {code:'ENOENT'})
	assert.deepEqual(await fs.readdir(target), ['notes'])
	await assert.rejects(ig.exportIndex({...options, path:dir, 'clean-target':true}), /source/)
	await fs.access(dir + '/one.jpg')
})

test('a resize rejection aborts the export before publishing the index', async t => {
	const {ig, target} = await fixture(t)
	ig.makeResizedImage = async () => { throw Error('resize failed') }
	await assert.rejects(ig.exportIndex({path:target, 'export-mode':'resize'}, 800), /resize failed/)
	await assert.rejects(fs.access(target), {code:'ENOENT'})
})

test('a clean export cannot move source photographs from a nested directory', async t => {
	const {ig, dir, gid} = await fixture(t)
	await fs.mkdir(dir + '/events')
	await fs.rename(dir + '/one.jpg', dir + '/events/one.jpg')
	ig.images[gid].path = 'events/one.jpg'
	await assert.rejects(ig.exportIndex({path:dir + '/events', 'clean-target':true}), /source/)
	await fs.access(dir + '/events/one.jpg')
})

test('read-only index checks report changes without saving', async () => {
	const check = load('features/filesystem').FileSystemLoader.actions.checkIndex.func
	const context = {
		indexCheckerActions: ['scan'],
		scan: () => ['frame'],
		saveIndex: () => assert.fail('unexpected save'),
	}
	assert.deepEqual(await check.call(context, {readOnly: true, linked: false}), [['frame']])
})

test('ribbon export waits for every selected real JPEG, including a rotated image', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const paths = Array.from({length:13}, (_, i) => dir + '/street ' + i + '.jpg')
	for(const name of paths) await jpeg(name, 400)
	ig.images = Images.fromArray(paths, dir)
	ig.data = Data.fromArray(ig.images.keys())
	const chosen = [ig.data.order[1], ig.data.order[6], ig.data.order[11]]
	ig.data.shiftImageUp(chosen[0])
	ig.images[chosen[0]].orientation = 90
	const resize = load('features/sharp').Sharp.actions.makeResizedImage.func
	ig.makeResizedImage = resize
	const target = dir + '/ribbons'
	await ig.exportImages(chosen, {path:target, 'export-mode':'resize', 'preview-size':200})
	assert.deepEqual((await fs.readdir(target)).sort(), ['fav', 'street 11.jpg', 'street 6.jpg'])
	assert.deepEqual(await fs.readdir(target + '/fav'), ['street 1.jpg'])
	const photo = await sharp(target + '/fav/street 1.jpg').metadata()
	assert.deepEqual([photo.width, photo.height], [50, 200])
	assert.equal((await sharp(paths[1]).metadata()).width, 400)
})

test('a ribbon copy error reaches the caller and does not replace the target', async t => {
	const {ig, dir, options, target} = await fixture(t)
	await fs.mkdir(target)
	await fs.writeFile(target + '/notes', 'keep')
	await fs.unlink(dir + '/large.jpg')
	await assert.rejects(ig.exportImages({...options, 'clean-target':true}), {code:'ENOENT'})
	assert.deepEqual(await fs.readdir(target), ['notes'])
})

test('merged cards export independently readable files with distinct names and tags', async t => {
	const dir = await tempDir(t)
	const left = grid(dir + '/left')
	const right = grid(dir + '/right')
	for(const [card, size] of [[left,400],[right,600]]){
		await fs.mkdir(card.location.path)
		await jpeg(card.location.path + '/one.jpg', size)
		await jpeg(card.location.path + '/preview.jpg', size / 2)
		card.images[card.data.current].preview = {'300px':'preview.jpg'}
	}
	right.data.tag(['marked', 'bookmark'])
	left.merge(left, right)
	const target = dir + '/merged'
	await left.exportIndex({path:target})
	await fs.rename(dir + '/left', dir + '/unplugged-left')
	await fs.rename(dir + '/right', dir + '/unplugged-right')
	const json = (await file.loadIndex(target))[target]
	const restored = left.prepareIndexForLoad(json, target)
	const [a,b] = restored.data.order
	assert.equal(restored.data.order.length, 2)
	assert.deepEqual(restored.data.getTags(a), [])
	assert.deepEqual(restored.data.getTags(b).sort(), ['bookmark','marked'])
	for(const [gid, width] of [[a,400],[b,600]]){
		const image = restored.images[gid]
		assert.equal((await sharp(target + '/' + image.path).metadata()).width, width)
		assert.equal((await sharp(target + '/' + image.preview['300px']).metadata()).width, width / 2)
	}
})

test('dropped files with identical names export as a self-contained index', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const cards = dir + '/Карты'
	const target = dir + '/Picks'
	const paths = []
	for(const [card, size] of [['A',400], ['B',600]]){
		const base = cards + '/' + card
		await fs.mkdir(base, {recursive:true})
		await jpeg(base + '/Кадр 01.jpg', size)
		await jpeg(base + '/preview.jpg', size / 2)
		paths.push(base + '/Кадр 01.jpg')
	}
	ig.loadURLs(paths)
	const order = ig.data.order.slice()
	for(const [i, gid] of order.entries()){
		ig.images[gid].preview = {'300px':path.dirname(paths[i]) + '/preview.jpg'}
	}
	await ig.exportIndex({path:target, 'clean-target':true})
	await fs.writeFile(target + '/notes', 'keep')
	await assert.rejects(ig.exportIndex({path:target, 'clean-target':false}), /already exists/)
	await ig.exportIndex({path:target, 'clean-target':true})
	const backup = (await fs.readdir(dir)).find(name => name.startsWith('.Picks.'))
	assert.equal(await fs.readFile(path.join(dir, backup, 'notes'), 'utf8'), 'keep')
	await fs.rename(cards, cards + '-offline')
	const restored = grid(target)
	await restored.loadIndex(target)
	assert.deepEqual(restored.data.order, order)
	for(const [i, gid] of order.entries()){
		const image = restored.images[gid]
		for(const [name, width] of [[image.path, 400+200*i], [image.preview['300px'], 200+100*i]]){
			assert.equal(path.isAbsolute(name), false)
			assert.equal((await sharp(path.join(target, name)).metadata()).width, width)
		}
		assert.equal(ig.images[gid].path, paths[i])
	}
})

test('clean export cannot replace a directory holding the only preview', async t => {
	const {ig, dir, gid} = await fixture(t)
	const path = dir + '/proofs'
	await fs.mkdir(path)
	await fs.rename(dir + '/large.jpg', path + '/large.jpg')
	ig.images[gid].preview['1200px'] = 'proofs/large.jpg'
	await assert.rejects(ig.exportIndex({path, 'clean-target':true}), /source/)
	await fs.access(path + '/large.jpg')
})

async function linkDirectory(source, dest){
	await fs.symlink(source, dest, process.platform === 'win32' ? 'junction' : 'dir')
}

test('clean export through an alias cannot move the source card', async t => {
	const dir = await tempDir(t)
	const card = dir + '/cards/A'
	await fs.mkdir(card, {recursive:true})
	const ig = grid(card)
	await jpeg(card + '/one.jpg', 360)
	await linkDirectory(dir + '/cards', dir + '/alias')
	await assert.rejects(ig.exportImages({path:dir + '/alias/A', 'clean-target':true}), /source/)
	await fs.access(card + '/one.jpg')
	assert.deepEqual(await fs.readdir(dir + '/cards'), ['A'])
})

test('clean export protects a photo reached through a linked folder', async t => {
	const {ig, dir, gid} = await fixture(t)
	const path = dir + '/originals'
	await fs.mkdir(path)
	await fs.rename(dir + '/one.jpg', path + '/one.jpg')
	await linkDirectory(path, dir + '/link')
	ig.images[gid].path = 'link/one.jpg'
	await assert.rejects(ig.exportIndex({path, 'clean-target':true}), /source/)
	await fs.access(path + '/one.jpg')
})

test('an existing export cannot redirect output through a linked subdirectory', async t => {
	const {ig, dir, gid, target} = await fixture(t)
	await fs.mkdir(dir + '/photos')
	await fs.rename(dir + '/one.jpg', dir + '/photos/one.jpg')
	ig.images[gid].path = 'photos/one.jpg'
	await fs.mkdir(target)
	await fs.mkdir(dir + '/other')
	await linkDirectory(dir + '/other', target + '/photos')
	await assert.rejects(ig.exportIndex({path:target, 'clean-target':false}), /linked directory/)
	assert.deepEqual(await fs.readdir(dir + '/other'), [])
})

test('export cannot create a new folder through an alias of the source index', async t => {
	const {ig, dir} = await fixture(t)
	await fs.mkdir(dir + '/.ImageGrid')
	await linkDirectory(dir + '/.ImageGrid', dir + '/alias')
	await assert.rejects(ig.exportIndex({path:dir + '/alias/sub/copy'}), /source/)
	assert.deepEqual(await fs.readdir(dir + '/.ImageGrid'), [])
})

test('merging files cannot silently replace an unrelated index with different names', async t => {
	const {ig, target} = await fixture(t)
	const index = path.join(target, '.ImageGrid')
	await file.writeIndex({images:{b:{path:'different.jpg'}}}, index, '20260101000000')
	await assert.rejects(ig.exportIndex({path:target, 'clean-target':false}), /index already exists/)
	assert.deepEqual(await fs.readdir(target), ['.ImageGrid'])
	assert.deepEqual(await fs.readdir(index), ['20260101000000-images.json'])
})

test('all eight EXIF orientations export the same pixels as an oriented original', async t => {
	const dir = await tempDir(t)
	const ig = grid(dir)
	const name = dir + '/corners.png'
	const {Sharp, normalizeOrientation} = load('features/sharp')
	ig.makeResizedImage = Sharp.actions.makeResizedImage.func
	ig.images = Images.fromArray([name], dir)
	ig.data = Data.fromArray(ig.images.keys())
	const pixels = Buffer.from([255,0,0, 0,255,0, 0,0,255, 0,255,255, 255,0,255, 255,255,0])
	for(let orientation=1; orientation<=8; orientation++){
		await sharp(pixels, {raw:{width:3, height:2, channels:3}})
			.withMetadata({orientation}).png().toFile(name)
		const expected = await sharp(name).autoOrient().raw().toBuffer({resolveWithObject:true})
		Object.assign(ig.images[ig.data.current], normalizeOrientation(orientation))
		const dest = path.join(dir, 'out-' + orientation)
		await ig.exportImages({path:dest, 'export-mode':'resize', 'preview-size':3})
		const out = sharp(path.join(dest, 'corners.png'))
		const actual = await out.raw().toBuffer({resolveWithObject:true})
		assert.deepEqual(actual.data, expected.data, 'EXIF orientation ' + orientation)
		assert.equal(actual.info.width, expected.info.width)
		assert.equal(actual.info.height, expected.info.height)
		assert.equal((await out.metadata()).orientation || 1, 1)
	}
})

test('switching archives while exporting cannot substitute a same-name photo', async t => {
	const {ig, dir, target} = await fixture(t)
	const other = dir + '/other'
	await fs.mkdir(other)
	await jpeg(other + '/one.jpg', 310)
	const next = grid(other)
	const pending = ig.exportImages({path:target, 'export-mode':'copy best match'})
	ig.images = next.images
	ig.data = next.data
	ig.location.path = other
	await assert.rejects(pending, /changed during export/)
	await assert.rejects(fs.access(target), {code:'ENOENT'})
})

test('resizing a dropped absolute path treats the photo name as literal', async t => {
	const {ig, dir, target} = await fixture(t)
	const name = '100%n %i #$&.jpg'
	await jpeg(dir + '/' + name, 400)
	ig.loadURLs([dir + '/' + name])
	ig.makeResizedImage = load('features/sharp').Sharp.actions.makeResizedImage.func
	await ig.exportIndex({path:target, 'export-mode':'resize'}, 200)
	const image = await exported(target, ig.data.current)
	assert.equal(image.path, name)
	assert.equal((await sharp(target + '/' + name).metadata()).width, 200)
})

test('ribbon resize leaves pattern characters inside a filename alone', async t => {
	const {ig, dir, target} = await fixture(t)
	const name = '100%n %i #$&.jpg'
	await jpeg(dir + '/' + name, 400)
	ig.loadURLs([dir + '/' + name])
	ig.makeResizedImage = load('features/sharp').Sharp.actions.makeResizedImage.func
	await ig.exportImages({path:target, 'export-mode':'resize', 'preview-size':200})
	assert.deepEqual(await fs.readdir(target), [name])
	assert.equal((await sharp(target + '/' + name).metadata()).width, 200)
})

test('changing archives after a resize keeps the existing export intact', async t => {
	const {ig, dir, target} = await fixture(t)
	await fs.mkdir(target)
	await fs.writeFile(target + '/notes', 'keep')
	const resize = load('features/sharp').Sharp.actions.makeResizedImage.func
	ig.makeResizedImage = async function(...args){
		await resize.apply(ig, args)
		ig.location.path = dir + '/next'
	}
	await assert.rejects(ig.exportIndex({
		path:target, 'export-mode':'resize', 'clean-target':true,
	}, 200), /changed during export/)
	assert.deepEqual(await fs.readdir(target), ['notes'])
	assert.equal(await fs.readFile(target + '/notes', 'utf8'), 'keep')
	assert.equal((await fs.readdir(dir)).some(name => name.includes('.export-')), false)
})
