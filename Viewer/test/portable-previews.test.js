const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const sharp = require('sharp')
const {main, migrateSourceFile} = require('../../Archive/media/img/my/work/process-archive.cjs')

function fixture(t){
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ig camera ')))
	t.after(() => fs.rmSync(root,{recursive:true, force:true, maxRetries:3}))
	const at = name => path.join(root,name)
	const write = (name, data) => {
		fs.mkdirSync(path.dirname(at(name)),{recursive:true})
		fs.writeFileSync(at(name),data) }
	return {root,at,write}
}

test('JPEG mode indexes the camera folders once each and skips generated previews and hidden files', async t => {
	const {root,at,write} = fixture(t)
	for(const name of ['card A/DCIM/101', 'card B/DCIM/101']){
		write(name+'/Photo.JPG', name)
		write(name+'/img.jpeg', name) }
	for(const name of ['.ImageGrid/1080', '.ig-verified-1', 'card B/preview (RAW)', 'hi-res (RAW)', 'metadata']){
		write(name+'/thumb.jpg','preview') }
	write('RAW/Photo.ARW','should not require ExifTool')
	write('RAW/._preview.jpg','thumbnail')
	const folders = []
	await main(['--jpeg',root],{async index(dir){
		await new Promise(resolve => setImmediate(resolve))
		folders.push(dir) }})
	assert.deepEqual(folders.sort(),[at('card A/DCIM/101'),at('card B/DCIM/101')])
	for(const dir of folders){
		assert.equal(fs.readFileSync(path.join(dir,'Photo.JPG'),'utf8'),path.relative(root,dir).split(path.sep).join('/')) }
	await assert.rejects(main(['--jpeg',root],{async index(){ throw Error('Index failed') }}),/Index failed/)
})

test('JPEG mode refuses unfinished transfers and conflicting options before indexing', async t => {
	const {root,at,write} = fixture(t)
	const index = t.mock.fn()
	await assert.rejects(main(['--jpeg'],{index}),/Expected a shoot/)
	await assert.rejects(main(['--skip-archive'],{index}),/Expected a shoot/)
	await assert.rejects(main(['--jpeg',root],{index}),/No camera JPEG/)
	write('card/DCIM/Photo.jpg','photo')
	for(const flag of ['-c','-l','--skip-cache','--skip-all','--skip-previews','--skip-archive']){
		await assert.rejects(main(['--jpeg',flag,root],{index}),/cannot be combined/) }
	write('second/.ig-pending-test/card/partial.JPG','partial')
	await assert.rejects(main(['--jpeg',root],{index}),/Unfinished card transfer/)
	await assert.rejects(main(['--jpeg',at('second/.ig-pending-test/card')],{index}),/transfer directory/)
	fs.mkdirSync(at('.ig-multi-open'))
	await assert.rejects(main(['--jpeg',at('card/DCIM')],{index}),/Unfinished multi-card/)
	assert.equal(index.mock.callCount(),0)
})

test('a missing ExifTool reports the RAW prerequisite and leaves JPEG mode available', t => {
	const {root,at,write} = fixture(t)
	write('card/DCIM/Photo.ARW','RAW')
	const script = require.resolve('../../Archive/media/img/my/work/process-archive.cjs')
	const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'))
	const p = spawnSync(process.execPath,[script,'--skip-cache',root],{
		encoding:'utf8', cwd:root, env:{...env,PATH:root}, timeout:15000,
	})
	assert.ifError(p.error)
	assert.notEqual(p.status,0)
	assert.match(p.stderr,/requires ExifTool.*--jpeg/)
	assert.equal(fs.readFileSync(at('card/DCIM/Photo.ARW'),'utf8'),'RAW')
	assert.deepEqual(fs.readdirSync(at('card')),['DCIM'])
})

test('sharp orients and resizes RAW previews without upscaling or replacing an older JPEG', async t => {
	const {root,at,write} = fixture(t)
	const source = sharp({create:{width:1800,height:800,channels:3,background:'red'}})
	write('hi-res (RAW)/large.jpg',await source.clone().withMetadata({orientation:6}).jpeg().toBuffer())
	write('hi-res (RAW)/small.jpg',await source.clone().resize(90).jpeg().toBuffer())
	write('preview (RAW)/large.jpg','earlier JPEG')
	const options = {sharp, index:t.mock.fn()}
	for(let i=0;i<2;i++){ await main(['--skip-archive',root],options) }
	assert.equal(options.index.mock.callCount(),2)
	assert.equal(fs.readFileSync(at('preview (RAW)/large.jpg'),'utf8'),'earlier JPEG')
	assert.equal(fs.readdirSync(at('preview (RAW)')).length,3)
	const large = await sharp(at('preview (RAW)/large_1.jpg')).metadata()
	assert.deepEqual([large.width, large.height, large.orientation],[400,900,1])
	const small = await sharp(at('preview (RAW)/small.jpg')).metadata()
	assert.deepEqual([small.width,small.height],[90,40])
	write('hi-res (RAW)/bad.jpg','unreadable')
	await assert.rejects(main(['--skip-archive',root],options),/unsupported image format/i)
	assert.equal(options.index.mock.callCount(),2)
	assert.equal(fs.readdirSync(at('preview (RAW)')).length,3)
})

test('shoot-relative logs travel across platforms and common preview paths cannot escape the shoot', async t => {
	const {root,at,write} = fixture(t)
	const src = 'card/DCIM/Frame.ARW'
	write(src,'RAW')
	assert.equal(migrateSourceFile(root,at(src),src),path.normalize(src))
	for(const name of ['../away','safe/../../away','safe\\..\\away','C:other','C:\\other','/absolute']){
		await assert.rejects(main(['--common-previews',name,root]),/relative preview directory/) }
	write('card/preview (RAW)/Frame.jpg','JPEG')
	const args = ['--skip-archive','--skip-cache','--common-previews','roll/one',root]
	await main(args)
	await main(args)
	const record = JSON.parse(fs.readFileSync(at('roll/one/.imagegrid-previews.jsonl'),'utf8'))
	assert.equal(record.source,'card/preview (RAW)/Frame.jpg')
	assert.deepEqual(fs.readdirSync(at('roll/one/preview (RAW)')),['Frame.jpg'])
})
