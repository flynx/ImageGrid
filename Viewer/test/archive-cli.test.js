const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')
const checkArchive = require('../scripts/check-archive.cjs')
const cli = path.resolve(__dirname,'../ig.js')

function temp(t){
	const dir = fs.mkdtempSync(path.join(os.tmpdir(),'ig-archive-'))
	t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}))
	return dir
}

test('archive import, verification and camera folder indexing need no external programs',t => {
	const home = temp(t)
	checkArchive(process.execPath,[cli],home,{...process.env,HOME:home,USERPROFILE:home})
})

test('help and invalid archive commands cannot create a shoot or modify the working directory',t => {
	const cwd = temp(t)
	function run(...args){
		const res = spawnSync(process.execPath,[cli,'archive',...args],{cwd,encoding:'utf8',timeout:15000})
		assert.ifError(res.error)
		return res }
	for(const args of [[],['import','--help'],['process','--jpeg','--help'],['check','--snapshot','--help']]){
		const res = run(...args)
		assert.equal(res.status,0,res.stderr)
		assert.match(res.stdout,/ig archive/) }
	fs.writeFileSync(path.join(cwd,'example.ARW'),'untouched')
	for(const args of [['other'],['verify'],['resume'],['finish','A','B'],
			['process','--jpeg'],['compress','--gzip'],['exif','--raw']]){
		assert.notEqual(run(...args).status,0,JSON.stringify(args)) }
	assert.deepEqual(fs.readdirSync(cwd),['example.ARW'])
})

test('import two same-name JPEGs, index both copies and detect later changes',t => {
	const cwd = temp(t)
	const run = (...args) => {
		const res = spawnSync(process.execPath,[cli,'archive',...args],{
			cwd,encoding:'utf8',timeout:30000,env:{...process.env,HOME:cwd,USERPROFILE:cwd}})
		assert.ifError(res.error)
		return res }
	const originals = ['naples-selection.jpg','naples-ribbons.jpg'].map(file =>
		fs.readFileSync(path.resolve(__dirname,'../doc/images',file)))
	const archive = path.join(cwd,'shoots')
	fs.mkdirSync(archive)
	for(const [i,image] of originals.entries()){
		const card = 'Card '+i
		fs.mkdirSync(path.join(cwd,card))
		fs.writeFileSync(path.join(cwd,card,'01.jpg'),image)
		fs.writeFileSync(path.join(cwd,card,'02.JpEg'),originals[1-i])
		const res = run('import','--multi',...(i ? ['--last'] : []),'--to','shoots',
			'--jpeg',card,'--title','Две карты')
		assert.equal(res.status,0,res.stderr) }
	const shoot = path.join(archive,fs.readdirSync(archive)[0])
	const cards = fs.readdirSync(shoot).filter(name => /^\d{8}\.\d+$/.test(name)).sort()
	assert.equal(cards.length,2)
	for(const [i,card] of cards.entries()){
		assert.deepEqual(fs.readFileSync(path.join(shoot,card,'01.jpg')),originals[i])
		const root = path.join(shoot,card,'.ImageGrid')
		const data = fs.readdirSync(root).find(f => f.endsWith('-data.json'))
		assert.equal(JSON.parse(fs.readFileSync(path.join(root,data),'utf8')).order.length,2) }
	// Whole-card receipts describe the pre-index tree. New files are changes.
	assert.notEqual(run('verify',shoot).status,0)
})

test('a missing Windows hidden-attribute tool leaves the completed index usable',t => {
	const home = temp(t)
	const index = path.join(home,'.ImageGrid')
	fs.mkdirSync(index)
	fs.writeFileSync(path.join(index,'data.json'),'{}')
	// Isolate platform detection and deliberately use a nonexistent System32.
	const probe = `
		const load = require('./cfg/requirejs')(require,process.cwd()).requirejs
		const file = load('imagegrid/file')
		process.env.SystemRoot = process.argv[1]
		Object.defineProperty(process,'platform',{value:'win32'})
		file.hideDirectory(require('node:path').join(process.argv[1],'.ImageGrid'))`
	const res = spawnSync(process.execPath,['-e',probe,home],{
		cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:15000})
	assert.ifError(res.error)
	assert.equal(res.status,0,res.stderr)
	assert.match(res.stderr,/Could not set the hidden attribute/)
	assert.equal(fs.readFileSync(path.join(index,'data.json'),'utf8'),'{}')
})
