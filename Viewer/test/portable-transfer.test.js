const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')

const tools = path.resolve(__dirname,'../../Archive/media/img/my/work')
const {sync} = require(path.join(tools,'sync-flash.cjs'))
const {verify,finish} = require(path.join(tools,'transfer.cjs'))

function fixture(t){
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ig card ')))
	t.after(() => fs.rmSync(root,{recursive:true,force:true,maxRetries:3}))
	const at = (...parts) => path.join(root,...parts)
	const out = at('vault')
	fs.mkdirSync(out)
	for(const id of ['A','B']){
		fs.mkdirSync(at(id,'DCIM','empty'),{recursive:true})
		fs.writeFileSync(at(id,'DCIM','01 $&.jpg'),id)
		fs.writeFileSync(at(id,'.hidden'),'same')
		fs.utimesSync(at(id,'DCIM','01 $&.jpg'),1704010000,1704010000) }
	const shoot = () => path.join(out,fs.readdirSync(out).find(n => n.startsWith('- ')))
	const env = {...process.env}
	for(const key in env){ if(key.toLowerCase() === 'path'){ delete env[key] } }
	env.PATH = at('no-programs')
	function run(args,input=''){
		const result = spawnSync(process.execPath,
			[path.join(tools,'sync-flash.cjs'),'--to','vault',...args],
			{cwd:root,env,input,encoding:'utf8',timeout:30000})
		assert.ifError(result.error)
		return result }
	return {at,out,shoot,run}
}

test('copy and verify a single card without Bash or external executables', t => {
	const {at,shoot,run} = fixture(t)
	const p = run(['--copy-only','A','--title','Серия & 1'])
	assert.equal(p.status,0,p.stderr)
	const dir = shoot()
	assert.match(path.basename(dir),/^- \d{8}\.001 - Серия & 1$/)
	const file = path.join(dir,'DCIM','01 $&.jpg')
	assert.equal(fs.statSync(file).mtimeMs,1704010000000)
	assert.equal(fs.readFileSync(path.join(dir,'.hidden'),'utf8'),'same')
	assert.deepEqual(fs.readdirSync(path.join(dir,'DCIM','empty')),[])
	assert.equal(verify(dir),1)
	fs.writeFileSync(file,'B')
	assert.throws(() => verify(dir),/changed/)
	assert.equal(fs.readFileSync(at('A','DCIM','01 $&.jpg'),'utf8'),'A')
	fs.writeFileSync(file,'A')
	fs.writeFileSync(path.join(dir,'generated.jpg'),'extra')
	assert.throws(() => verify(dir),/changed/)
})

test('verified multi-card import works with piped answers, duplicate names and no PATH', t => {
	const {shoot,run} = fixture(t)
	const p = run(['--copy-only','--interactive'],'A\r\nTrip\r\ny\r\ny\r\nB\r\nn\r\n')
	assert.equal(p.status,0,p.stderr)
	const dir = shoot()
	assert.equal(verify(dir),2)
	const cards = fs.readdirSync(dir).filter(n => /^\d/.test(n)).sort()
	assert.deepEqual(cards.map(n => fs.readFileSync(path.join(dir,n,'DCIM','01 $&.jpg'),'utf8')),['A','B'])
	fs.unlinkSync(path.join(dir,cards[0],'.hidden'))
	assert.throws(() => verify(dir),/Earlier card changed/)
})

test('closing the prompt early preserves the open session for explicit finish', t => {
	const {shoot,run} = fixture(t)
	const p = run(['--copy-only','--interactive'],'A\nTrip\ny\n')
	assert.notEqual(p.status,0)
	assert.match(p.stderr,/Input closed/)
	assert.throws(() => verify(shoot()),/Unfinished/)
	finish(shoot())
	assert.equal(verify(shoot()),1)
})

test('native resume checks the original and keeps a failed copy untouched', t => {
	const {at,out,shoot,run} = fixture(t)
	const initial = run(['--copy-only','A'])
	assert.equal(initial.status,0,initial.stderr)
	const record = fs.readdirSync(out).find(n => n.startsWith('.ig-verified-'))
	const pending = path.join('vault',record.replace('verified','pending'))
	fs.renameSync(path.join(out,record),at(pending))
	fs.renameSync(shoot(),at(pending,'card'))
	fs.writeFileSync(at(pending,'card','partial'),'incomplete')
	const resume = card => run(['--copy-only','--resume',pending,card])
	assert.match(resume('B').stderr,/does not match/)
	const success = resume('A')
	assert.equal(success.status,0,success.stderr)
	const old = fs.readdirSync(path.join(out,record)).find(n => n.startsWith('.previous-'))
	assert.equal(fs.readFileSync(path.join(out,record,old,'card','partial'),'utf8'),'incomplete')
	assert.equal(verify(shoot()),1)
})

test('invalid flags, source aliases and nested paths cannot start a transfer', t => {
	const {at,out,run} = fixture(t)
	for(const args of [['--title','--copy-only','A'],['--to','--copy-only','A'],
			['--resume','--copy-only','A'],['--base','--copy-only','A'],['--copy-only','--jpeg','A'],['--last','A'],['--copy-only','vault'],
			['--copy-only','.'],['--copy-only','A','--title','../other']]){
		assert.notEqual(run(args).status,0,args.join(' ')) }
	fs.symlinkSync(out,at('alias'),'junction')
	assert.notEqual(run(['--copy-only','alias']).status,0)
	fs.symlinkSync(out,at('A','link'),'junction')
	assert.notEqual(run(['--copy-only','A']).status,0)
	assert.deepEqual(fs.readdirSync(out),[])
})

test('JPEG indexing runs only on the complete shoot and compression is opt-in', async t => {
	const {at,out,shoot} = fixture(t)
	const calls = []
	const options = {
		processArchive:async args => calls.push(['index',...args]),
		compress:async args => calls.push(['compress',...args]),
	}
	const opts = ['--to',out,'--multi','--title','Trip','--jpeg']
	await sync([...opts,at('A')],options)
	assert.deepEqual(calls,[])
	await sync([...opts,'--last',at('B')],options)
	assert.deepEqual(calls,[['index','--jpeg',shoot()]])
	await sync(['--to',out,'--compress',at('A')],options)
	assert.deepEqual(calls.slice(1).map(call => call[0]),['index','compress'])
})
