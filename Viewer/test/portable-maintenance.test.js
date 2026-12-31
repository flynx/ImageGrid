const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const {gunzipSync} = require('node:zlib')

const media = path.resolve(__dirname,'../../Archive/media')
const scripts = path.join(media,'img/my/work')
const compress = path.join(scripts,'compress-archive.cjs')
const exif = path.join(scripts,'update-exif.cjs')
const check = path.join(media,'tree.cjs')

function fixture(t){
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'ig maintenance '))
	t.after(() => fs.rmSync(cwd,{recursive:true,force:true}))
	const file = name => path.join(cwd,name)
	const write = (name,data) => {
		fs.mkdirSync(path.dirname(file(name)),{recursive:true})
		fs.writeFileSync(file(name),data) }
	// Invoke Node directly. No Bash, gzip, find, tree or diff on PATH.
	const run = (...args) => {
		const r = spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:30000,
			env:{...process.env,PATH:cwd}})
		assert.ifError(r.error)
		assert.equal(r.signal,null)
		return r }
	return {file,write,run}
}

test('portable gzip preserves originals, pending cards, receipts and existing output', t => {
	const {file,write,run} = fixture(t)
	const shoot = '- 20261231 - 東京'
	const target = shoot+'/shots & prints/hand $ (1).ARW'
	const raw = Buffer.alloc(512*1024,91)
	write(target,raw)
	for(const kind of ['pending','verified']){
		write(shoot+'/.ig-'+kind+'-123/old.ARW','earlier') }
	const p = run(compress,'--gzip',shoot)
	assert.equal(p.status,0,p.stderr)
	assert.deepEqual(gunzipSync(fs.readFileSync(file(target+'.gz'))),raw)
	for(const kind of ['pending','verified']){
		assert.ok(!fs.existsSync(file(shoot+'/.ig-'+kind+'-123/old.ARW.gz'))) }
	write(target+'.gz','previous')
	assert.notEqual(run(compress,'--gzip',shoot).status,0)
	assert.deepEqual(fs.readFileSync(file(target)),raw)
	assert.equal(fs.readFileSync(file(target+'.gz'),'utf8'),'previous')
	assert.notEqual(run(compress,'--ext','--','--gzip',shoot).status,0)
})

test('ExifTool gets literal names and the whole batch is checked before any writes', t => {
	const {file,write,run} = fixture(t)
	write('stub.cjs',`
		require('node:child_process').execFileSync = (tool,args) => {
			require('node:fs').appendFileSync('called',JSON.stringify([tool,...args])+'\\n') }`)
	const update = () => run('--require',file('stub.cjs'),exif,'--raw','shoot')
	const name = 'x & y $(5)'
	write('shoot/preview/a.jpg','first')
	write('shoot/a.ARW','raw')
	write('shoot/hi-res/'+name+'.jpg','second')
	write('shoot/card 1/'+name+'.ARW','raw1')
	write('shoot/card 2/'+name+'.ARW','raw2')
	const bad = update()
	assert.notEqual(bad.status,0)
	assert.match(bad.stderr,/ambiguous/)
	assert.ok(!fs.existsSync(file('called')))
	fs.unlinkSync(file('shoot/card 2/'+name+'.ARW'))
	write('shoot/hi-res/'+name+'.jpg_original','backup')
	assert.match(update().stderr,/backup/)
	assert.ok(!fs.existsSync(file('called')))
	fs.unlinkSync(file('shoot/hi-res/'+name+'.jpg_original'))
	const p = update()
	assert.equal(p.status,0,p.stderr)
	const calls = fs.readFileSync(file('called'),'utf8').trim().split('\n').map(line => JSON.parse(line))
	assert.equal(calls.length,2)
	assert.deepEqual(calls[1],['exiftool','-P','-tagsFromFile',
		fs.realpathSync(file('shoot/card 1/'+name+'.ARW')),'-EXIF:all',
		fs.realpathSync(file('shoot/hi-res/'+name+'.jpg'))])
})

test('portable tree checks read an older listing, detect changes and rotate only on request', t => {
	const {file,write,run} = fixture(t)
	write('shoot/card/a.jpg','one')
	assert.match(run(check,'shoot').stderr,/No baseline/)
	assert.ok(!fs.existsSync(file('shoot/.tree')))
	fs.mkdirSync(file('shoot/.tree'))
	const size = name => '['+String(fs.statSync(file(name)).size).padStart(11)+']  '
	const before = size('shoot')+'.\n└── '+size('shoot/card')+'card\n    └── '+
		size('shoot/card/a.jpg')+'a.jpg\n\n2 directories, 1 file\n'
	write('shoot/.tree/CURRENT',before)
	const first = run(check,'shoot')
	assert.equal(first.status,0,first.stderr)
	write('shoot/card/a.jpg','replaced')
	const changed = run(check,'shoot')
	assert.notEqual(changed.status,0)
	assert.match(changed.stdout,/a\.jpg/)
	assert.deepEqual(fs.readdirSync(file('shoot/.tree')),['CURRENT'])
	const snapshot = () => run(check,'--snapshot','shoot')
	assert.equal(snapshot().status,0)
	assert.equal(fs.readFileSync(file('shoot/.tree/LAST'),'utf8'),before)
	assert.equal(run(check,'shoot').status,0)
	assert.equal(snapshot().status,0)
	assert.equal(fs.readdirSync(file('shoot/.tree')).length,4)
})

test('tree does not follow a linked .tree directory or replace a linked baseline', t => {
	const {file,write,run} = fixture(t)
	write('other/CURRENT','untouched')
	fs.mkdirSync(file('shoot'))
	const link = file('shoot/.tree')
	fs.symlinkSync(file('other'),link,process.platform === 'win32' ? 'junction' : 'dir')
	assert.notEqual(run(check,'--snapshot','shoot').status,0)
	fs.unlinkSync(link)
	fs.mkdirSync(link)
	fs.linkSync(file('other/CURRENT'),file('shoot/.tree/CURRENT'))
	assert.notEqual(run(check,'--snapshot','shoot').status,0)
	assert.equal(fs.readFileSync(file('other/CURRENT'),'utf8'),'untouched')
	assert.deepEqual(fs.readdirSync(link),['CURRENT'])
})

test('maintenance commands require explicit CLI paths and protect nested pending transfers', t => {
	const {file,write,run} = fixture(t)
	const entry = path.resolve(__dirname,'../ig.js')
	write('target.ARW','untouched')
	for(const [script,command,flag] of [[compress,'compress','--gzip'],[exif,'exif','--raw']]){
		const missing = run(entry,'archive',command,flag)
		assert.notEqual(missing.status,0)
		assert.match(missing.stderr,/explicit archive directory/)
		assert.ok(!fs.existsSync(file('target.ARW.gz')))
		for(const parent of ['.ig-pending-123','.ig-verified-abc','incomplete']){
			const folder = parent+'/card/DCIM'
			write(folder+'/x.ARW','photo')
			if(parent === 'incomplete'){ write(parent+'/.ig-multi-open/receipt','') }
			const p = run(script,flag,folder)
			assert.notEqual(p.status,0,p.stderr)
			assert.match(p.stderr,/transfer directory|Unfinished/)
			assert.ok(!fs.existsSync(file(folder+'/x.ARW.gz'))) } }
})
