const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

const scripts = path.resolve(__dirname, '../../Archive/media/img/my/work')
function fixture(t){
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ig archive '))
	t.after(() => fs.rmSync(cwd, {force:true, recursive:true}))
	const file = name => path.join(cwd, name)
	const write = (name, data) => {
		fs.mkdirSync(path.dirname(file(name)), {recursive:true})
		fs.writeFileSync(file(name), data, {mode:0o755}) }
	const read = name => fs.readFileSync(file(name), 'utf8')
	const run = (script, ...args) => spawnSync('bash', [path.join(scripts,script+'.sh'), ...args], {
		cwd, timeout:15000, encoding:'utf8',
		env:{...process.env,PATH:file('bin')+':'+process.env.PATH} })
	return {file, write, read, run}
}
const unix = {skip:process.platform === 'win32'}
test('collect previews twice without replacing legacy backups, originals or numbered files', unix, t => {
	const {file,write,read,run} = fixture(t)
	const dest = 'shoot/all/preview (RAW)/'
	const names = ['IMG.jpg','IMG.jpg.~1~','IMG_1.jpg']
	for(const name of names){ write(dest+name, name) }
	for(const name of ['card A','card B']){ write('shoot/'+name+'/preview (RAW)/IMG.jpg', name) }
	function collect(...opts){
		const p = run('process-archive', ...opts, '--common-previews','all',file('shoot'))
		assert.equal(p.status,0,p.stderr) }
	assert.equal(run('process-archive','--skip-all','--common-previews','all','shoot').status,0)
	assert.deepEqual(fs.readdirSync(file(dest)).sort(), names)
	for(let i=0; i<2; i++){
		collect('--skip-archive','--skip-cache')
		for(const name of names){ assert.equal(read(dest+name),name) }
		assert.deepEqual(fs.readdirSync(file(dest)).map(name=>read(dest+name)).sort(),
			[...names,'card A','card B'].sort()) }
	write('shoot/card A/preview (RAW)/IMG.jpg','edited')
	assert.equal(read(dest+'IMG_2.jpg'),'card A')
})
test('skip-all, missing inputs, escaped paths, symlink destinations and cache errors', unix, t => {
	const {file,write,run} = fixture(t)
	write('shoot/card/preview (RAW)/x.jpg','x')
	write('bin/ig','#!/bin/sh\nexit 31\n')
	fs.symlinkSync(file('bin'),file('shoot/link'))
	for(const args of [['--skip-archive','shoot'],['missing'],
			['--skip-archive','--skip-cache','--common-previews','../bad','shoot'],
			['--skip-archive','--skip-cache','--common-previews','link','shoot']]){
		assert.notEqual(run('process-archive',...args).status,0, args.join(' ')) }
	assert.deepEqual(fs.readdirSync(file('bin')),['ig'])
})
