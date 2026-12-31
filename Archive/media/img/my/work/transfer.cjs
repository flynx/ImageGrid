// One writer per shoot. Only a verified directory can become a visible card.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const exists = file => fs.lstatSync(file,{throwIfNoEntry:false})

function fingerprint(root){
	const hash = createHash('sha256')
	let files = 0
	const buf = Buffer.allocUnsafe(1024*1024)
	function scan(dir){
		for(const name of fs.readdirSync(dir).sort()){
			const file = path.join(dir,name)
			const stat = fs.lstatSync(file)
			hash.update(JSON.stringify([path.relative(root,file),stat.isDirectory() ? 'dir' : stat.size]))
			if(stat.isDirectory()){ scan(file); continue }
			if(!stat.isFile()){ throw Error('Not a regular card file: '+file) }
			files++
			const fd = fs.openSync(file,'r')
			try {
				let n
				while((n = fs.readSync(fd,buf,0,buf.length,null)) > 0){
					hash.update(buf.subarray(0,n)) }
			} finally { fs.closeSync(fd) } } }
	scan(root)
	if(!files){ throw Error('Empty card: '+root) }
	return hash.digest('hex')
}

function transfer([src, method, multi, title, resume]){
	src = fs.realpathSync(src)
	const cwd = fs.realpathSync('.')
	if(cwd === src || cwd.startsWith(src+path.sep) || src === path.parse(src).root){
		throw Error('The archive cannot be inside the card') }
	if(/[\\/\r\n]/.test(title)){ throw Error('Invalid shoot title') }
	const day = new Date()
	const date = [day.getFullYear(),day.getMonth()+1,day.getDate()].map(n=>String(n).padStart(2,'0')).join('')
	const suffix = title ? ' - '+title : ''
	let parent = multi ? path.join(cwd,'- '+date+suffix) : cwd
	const prefix = (multi ? '' : '- ')+date+'.'
	const hash = fingerprint(src)
	let target, staging
	if(resume){
		staging = fs.realpathSync(resume)
		parent = path.dirname(staging)
		if((multi ? path.dirname(parent) : parent) !== cwd ||
				!path.basename(staging).startsWith('.ig-pending-')){
			throw Error('Invalid pending transfer: '+staging) }
		const record = JSON.parse(fs.readFileSync(path.join(staging,'transfer.json'),'utf8'))
		if(record.hash !== hash || record.multi !== multi || record.title !== title ||
				path.basename(record.name) !== record.name || !/^(?:- )?\d{8}\.\d+/.test(record.name)){
			throw Error('Card or shoot does not match pending transfer') }
		target = path.join(parent,record.name)
	} else {
		if(!exists(parent)){ fs.mkdirSync(parent) }
		if(!exists(parent).isDirectory()){ throw Error('Invalid shoot directory: '+parent) }
		const pending = fs.readdirSync(parent).find(name=>name.startsWith('.ig-pending-'))
		if(pending){ throw Error('Resolve the pending transfer with --resume '+path.join(parent,pending)) }
		let n = 0
		do {
			const name = prefix+String(++n).padStart(3,'0')+(multi ? '' : suffix)
			target = path.join(parent,name)
		} while(exists(target))
		staging = fs.mkdtempSync(path.join(parent,'.ig-pending-'))
		fs.writeFileSync(path.join(staging,'transfer.json'),JSON.stringify({
			name:path.basename(target),hash,multi,title
		})+'\n',{flag:'wx'}) }
	if(exists(target)){ throw Error('Destination exists: '+target) }
	console.error('Pending transfer:', staging)
	const copy = path.join(staging,'card')
	if(!exists(copy)){ fs.mkdirSync(copy) }
	if(!exists(copy).isDirectory()){ throw Error('Invalid staging directory') }
	// Never follow a link from an interrupted copy.
	if(fs.readdirSync(copy,{recursive:true,withFileTypes:true}).some(e=>!e.isFile() && !e.isDirectory())){
		throw Error('Unexpected entry in staging directory') }
	const args = method === 'cp' ? ['-Rp',src+'/.',copy] : ['-art','--checksum',src+'/',copy+'/']
	execFileSync(method,args,{stdio:['ignore',2,2]})
	if(fingerprint(copy) !== hash || fingerprint(src) !== hash){
		throw Error('Verification failed. Keep the card and retry with --resume '+staging) }
	if(exists(target)){ throw Error('Destination exists: '+target) }
	fs.renameSync(copy,target)
	// Retain the completed record separately from the card.
	fs.renameSync(staging, path.join(parent,path.basename(staging).replace('.ig-pending-','.ig-verified-')))
	console.log(multi ? parent : target)
}
try { transfer(process.argv.slice(2)) }
catch(err){ console.error(err.message); process.exitCode = 1 }
