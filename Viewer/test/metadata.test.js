const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {Data} = load('imagegrid/data')
const {MetadataReader} = load('features/metadata')
const readMetadata = MetadataReader.actions.readMetadata.func

function fixture(t){
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'imagegrid-metadata-'))
	t.after(() => fs.rmSync(folder, {recursive: true, force: true}))
	const filename = ext => path.join(folder, 'frame.' + ext)
	fs.writeFileSync(filename('jpg'), 'jpeg')
	const calls = t.mock.method(load('exiftool'), 'metadata', (source, done) => {
		const kind = String(source)
		if(kind == 'jpeg'){
			done(null, {rating: 1, caption: 'image'})
		} else if(kind == 'xmp'){
			done(null, {rating: 4})
		} else {
			done(new Error('invalid sidecar'))
		}
	})
	const ctx = {
		data: Data.fromArray(['a', 'b']),
		images: {a: {orientation: 90, flipped: ['horizontal']}, b: {}},
		getImagePath: () => filename('jpg'),
		markChanged: t.mock.fn(),
	}
	return {ctx, filename, calls}
}

for(const ext of ['xmp', 'XMP']){
	test('a .' + ext + ' sidecar overrides EXIF on the requested image only', async t => {
		const {ctx, filename} = fixture(t)
		fs.writeFileSync(filename(ext), 'xmp')
		const printed = t.mock.method(console, 'log', () => {})
		const pending = readMetadata.call(ctx, 'sync')
		ctx.data.focusImage('b')
		await pending
		const a = ctx.images.a
		assert.equal(a.metadata.rating, 4)
		assert.equal(a.metadata.caption, 'image')
		assert.equal(a.metadata.ImageGridMetadata, 'full')
		assert.equal(a.orientation, 90)
		assert.deepEqual(a.flipped, ['horizontal'])
		assert.deepEqual(ctx.images.b, {})
		assert.deepEqual(ctx.markChanged.mock.calls[0].arguments, ['images', ['a']])
		assert.equal(printed.mock.callCount(), 0)
	})
}

for(const kind of ['missing', 'unreadable', 'corrupt']){
	test('embedded metadata remains usable with the sidecar ' + kind, async t => {
		const {ctx, filename, calls} = fixture(t)
		if(kind == 'unreadable'){
			fs.mkdirSync(filename('xmp'))
		} else if(kind == 'corrupt'){
			fs.writeFileSync(filename('xmp'), 'broken')
		}
		await readMetadata.call(ctx, 'sync', 'a')
		assert.equal(ctx.images.a.metadata.rating, 1)
		assert.equal(calls.mock.callCount(), kind == 'corrupt' ? 2 : 1)
	})
}

test('reloading an index while a read is pending leaves the replacement image alone', async t => {
	const {ctx} = fixture(t)
	const pending = readMetadata.call(ctx, 'sync', 'a')
	ctx.images.a = {}
	await pending
	assert.deepEqual(ctx.images.a, {})
	assert.equal(ctx.markChanged.mock.callCount(), 0)
})

test('an unavailable metadata reader preserves the partial cache for retry', async t => {
	const {ctx, calls} = fixture(t)
	const partial = {ImageGridMetadata: 'partial', rating: 1}
	ctx.images.a.metadata = {...partial}
	calls.mock.mockImplementation((source, done) => done(new Error('missing exiftool')))
	await assert.rejects(readMetadata.call(ctx, 'sync', 'a'), /missing exiftool/)
	assert.deepEqual(ctx.images.a.metadata, partial)
	assert.equal(ctx.markChanged.mock.callCount(), 0)
})

test('preview updates never move the original marks next to the dialog image', t => {
	// The renderer is normally skipped in Node. No DOM is needed for this hook.
	load.undef('imagegrid/ribbons')
	global.window = {}
	t.after(() => { delete global.window })
	const {Ribbons} = load('imagegrid/ribbons')
	const image = {after: t.mock.fn()}
	const context = {
		getImage: () => image,
		getImageMarks: () => 'marks',
		__image_updaters: [t.mock.fn()],
	}
	const update = Ribbons.prototype.callImageUpdaters.bind(context)
	update('a', null, {nochrome: true})
	assert.equal(image.after.mock.callCount(), 0)
	update('a')
	assert.equal(image.after.mock.callCount(), 1)
	assert.equal(context.__image_updaters[0].mock.callCount(), 2)
})

test('late metadata replies do not redraw a closed dialog or a replacement index', async t => {
	const {MetadataFSUI} = load('features/metadata')
	const show = MetadataFSUI.handlers.find(([name]) => name == 'showMetadata.pre')[1]
	for(const action of ['close', 'replace', 'failure', 'success']){
		let close
		const client = {
			close: fn => { close = fn },
			wait(){},
			update: t.mock.fn(),
			updateMetadata: t.mock.fn(),
		}
		const ctx = {
			data: Data.fromArray(['a']),
			images: {a: {}},
			readMetadata: () => action == 'failure' ? Promise.reject(new Error()) : Promise.resolve(),
		}
		show.call(ctx)(client)
		if(action == 'close'){
			close()
		} else if(action == 'replace'){
			ctx.images.a = {}
		}
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(client.updateMetadata.mock.callCount(), action == 'success' ? 1 : 0)
		assert.equal(client.update.mock.callCount(), action == 'failure' ? 1 : 0)
	}
})

test('the metadata dialog waits for individual background queue results', async t => {
	const {MetadataFSUI} = load('features/metadata')
	const show = MetadataFSUI.handlers.find(([name]) => name == 'showMetadata.pre')[1]
	let finish
	const pending = new Promise(resolve => { finish = resolve })
	const client = {close(){}, wait(){}, updateMetadata: t.mock.fn()}
	const ctx = {
		data: Data.fromArray(['a']),
		images: {a: {}},
		readMetadata: () => Promise.resolve([pending]),
	}
	show.call(ctx)(client)
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(client.updateMetadata.mock.callCount(), 0)
	finish()
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(client.updateMetadata.mock.callCount(), 1)
})

test('both EXIF readers report the orientation written by the packaged version of sharp', async () => {
	const sharp = require('sharp')
	const photo = await sharp({create:{width:75, height:50, channels:3, background:'red'}})
		.withMetadata({orientation:6}).jpeg().toBuffer()
	const metadata = await sharp(photo).metadata()
	assert.equal(require('exif-reader')(metadata.exif).image.Orientation, 6)
	assert.equal(require('exifreader').load(photo).Orientation.value, 6)
})

test('sharp cache completion cannot mark a replacement archive dirty', async t => {
	const {Sharp} = load('features/sharp')
	const {ctx,filename} = fixture(t)
	await require('sharp')({create:{width:40,height:30,channels:3,background:'red'}})
		.jpeg().toFile(filename('jpg'))
	ctx.config = {}
	ctx.ribbons = {updateImage:t.mock.fn()}
	const pending = Sharp.actions.cacheMetadata.func.call(ctx,'sync','a')
	ctx.images.a = {}
	await pending
	assert.deepEqual(ctx.images.a,{})
	assert.equal(ctx.markChanged.mock.callCount(),0)
	assert.equal(ctx.ribbons.updateImage.mock.callCount(),0)
})

test('reading metadata cannot adopt a changed file in an index without birth times', async t => {
	const {ctx, filename} = fixture(t)
	const verify = load('features/filesystem').FileSystemInfo.actions.verifyCachedPreview.func
	ctx.verifyCachedPreview = img => verify.call(ctx, img)
	const img = ctx.images.a
	img.path = filename('jpg')
	img.base_path = path.dirname(img.path)
	img.size = fs.statSync(img.path).size
	img.mtime = new Date(0)
	await assert.rejects(readMetadata.call(ctx, 'sync', 'a'), /Original changed/)
	assert.equal(img.mtime.getTime(), 0)
	assert.equal(img.birthtime, undefined)
	assert.equal(img.metadata, undefined)
	assert.equal(ctx.markChanged.mock.callCount(), 0)
})
