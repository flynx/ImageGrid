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
for(const name of ['location','history','recover','tags','comments','filesystem']){
	load('features/' + name)
}
const {ImageGridFeatures} = load('features/core')

const date = '20260101000000'

async function fixture(t){
	const root = await fs.mkdtemp(path.join(os.tmpdir(), 'imagegrid-'))
	t.after(() => fs.rm(root, {recursive:true, force:true}))
	const dir = root.replaceAll('\\', '/')
	const ig = ImageGridFeatures.setup(['fs-writer','fs-save-history','cache','changes','tags','-ui'])
	ig.logger = {push(){return this}, emit(){}}
	const images = Images.fromArray([dir + '/one.jpg'], dir)
	await file.writeIndex({
		images: images.json(), data: Data.fromArray(images.keys()).json(),
		'comments/save': {[date]:'first selection'},
	}, dir + '/.ImageGrid', date)
	return {dir, ig}
}

test('saving immediately after opening preserves earlier comments and the new one', async t => {
	const {dir, ig} = await fixture(t)
	await ig.loadIndex(dir)
	assert.equal(ig.getSaveComment(date), 'first selection')
	ig.setSaveComment('for print')
	const saved = await ig.saveIndex()
	const reloaded = (await fixture(t)).ig
	await reloaded.loadIndex(dir)
	assert.equal(reloaded.getSaveComment(date), 'first selection')
	assert.equal(reloaded.getSaveComment(saved.date), 'for print')
	assert.equal(reloaded.getSaveComment(), '')
	await reloaded.loadIndex(dir, date)
	assert.equal(reloaded.getSaveComment(saved.date), '')
})

test('switching to a new folder cannot carry comments from another card', async t => {
	const {dir, ig} = await fixture(t)
	await ig.loadIndex(dir)
	await ig.loadComments()
	const other = dir + '/other'
	await fs.mkdir(other)
	await fs.writeFile(other + '/two.jpg', 'fixture')
	await ig.loadImages(other)
	assert.equal(ig.getSaveComment(date), '')
	ig.setSaveComment('second card')
	const saved = await ig.saveIndex()
	assert.equal(ig.getSaveComment(saved.date), 'second card')
})

test('a broken comment file leaves the active edit and its notes intact', async t => {
	const {dir, ig} = await fixture(t)
	await ig.loadIndex(dir)
	await ig.loadComments()
	ig.setSaveComment('keep this edit')
	const other = (await fixture(t)).dir
	await fs.writeFile(other + '/.ImageGrid/comments/' + date + '-save.json', '{')
	await assert.rejects(ig.loadIndex(other), /save.json/)
	assert.equal(ig.location.path, dir)
	assert.equal(ig.getSaveComment(), 'keep this edit')
	assert.ok(ig.changes)
})
