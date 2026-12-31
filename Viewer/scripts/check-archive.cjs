// Exercise the actual CLI with no external utilities, including when launched
// from an extracted ZIP. Use a disposable archive outside the checkout.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')

module.exports = function checkArchive(executable, flags, home, environment){
	const cwd = fs.mkdtempSync(path.join(home,'Archive test '))
	const card = path.join(cwd,'Card A')
	const dest = path.join(cwd,'Archive')
	const name = 'camera (01) & 02.JPG'
	const jpg = fs.readFileSync(path.resolve(__dirname,'../doc/images/naples-selection.jpg'))
	fs.mkdirSync(path.join(card,'DCIM'),{recursive:true})
	fs.writeFileSync(path.join(card,'DCIM',name),jpg)
	fs.mkdirSync(dest)
	const env = {...environment}
	for(const key of Object.keys(env)){
		if(/^(path|node_path|node_options|electron_run_as_node)$/i.test(key)){ delete env[key] } }
	env.PATH = cwd
	function run(...args){
		const res = spawnSync(executable,[...flags,'archive',...args],{
			cwd,env,encoding:'utf8',timeout:45000,windowsHide:true})
		assert.ifError(res.error)
		assert.equal(res.status,0,JSON.stringify(args)+'\n'+res.stderr+res.stdout) }

	run('import','--to','Archive','--copy-only','Card A','--title','Trip')
	const shoots = fs.readdirSync(dest).filter(n => n.startsWith('- '))
	assert.equal(shoots.length,1)
	const shoot = path.join(dest,shoots[0])
	const dcim = path.join(shoot,'DCIM')
	assert.deepEqual(fs.readdirSync(dcim),[name])
	run('verify',shoot)
	run('process','--jpeg',shoot)
	const index = path.join(dcim,'.ImageGrid')
	const data = fs.readdirSync(index).find(n => n.endsWith('-data.json'))
	assert.ok(data,'Missing camera index')
	assert.equal(JSON.parse(fs.readFileSync(path.join(index,data),'utf8')).order.length,1)
	assert.deepEqual(fs.readFileSync(path.join(dcim,name)),jpg)
	assert.deepEqual(fs.readdirSync(path.join(card,'DCIM')),[name])
	assert.deepEqual(fs.readFileSync(path.join(card,'DCIM',name)),jpg)
	console.log('Verified card import, receipt and JPEG index without external utilities')
}
