// One writer per shoot. Only a verified directory can become a visible card.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const exists = file => fs.lstatSync(file,{throwIfNoEntry:false})

// Keep existing Unix receipts identical and make new receipts portable.
function fingerprint(root, nativeSeparators=false){
	const hash = createHash('sha256')
	let files = 0
	const buf = Buffer.allocUnsafe(1024*1024)
	function scan(dir){
		for(const name of fs.readdirSync(dir).sort()){
			const file = path.join(dir,name)
			const stat = fs.lstatSync(file)
			const relative = path.relative(root,file)
			const key = nativeSeparators ? relative : relative.split(path.sep).join('/')
			hash.update(JSON.stringify([key,stat.isDirectory() ? 'dir' : stat.size]))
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

function matches(root, expected){
	return fingerprint(root) === expected ||
		(process.platform === 'win32' && fingerprint(root,true) === expected)
}

function inside(base,dir){
	const rel = path.relative(base,dir)
	if(!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep)){ return true }
	// Distinct strings can identify the same directory on a case-insensitive
	// or Unicode-normalizing volume. Never let a copy recurse into itself.
	const a = fs.statSync(base,{bigint:true,throwIfNoEntry:false})
	if(!a?.ino){ return false }
	for(;;){
		const b = fs.statSync(dir,{bigint:true})
		if(a.dev === b.dev && a.ino === b.ino){ return true }
		const parent = path.dirname(dir)
		if(parent === dir){ return false }
		dir = parent }
}

// A Windows drive letter can be the memory card itself, including its root.
// The POSIX root and the active Windows system volume are never cards.
function isSystemRoot(dir){
	if(dir !== path.parse(dir).root){ return false }
	const system = process.env.SystemDrive || 'C:'
	return process.platform !== 'win32' || dir.slice(0,2).toLowerCase() === system.toLowerCase()
}

function copyTree(src,dest){
	for(const name of fs.readdirSync(src)){
		const from = path.join(src,name)
		const to = path.join(dest,name)
		const stat = fs.lstatSync(from)
		if(stat.isDirectory()){
			fs.mkdirSync(to)
			copyTree(from,to)
		} else if(stat.isFile()){
			fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)
		} else { throw Error('Not a regular card file: '+from) }
		fs.utimesSync(to,stat.atime,stat.mtime) }
}

function readRecord(receipt){
	const record = path.join(receipt,'transfer.json')
	const stat = exists(record)
	if(!exists(receipt)?.isDirectory() || !stat?.isFile() || stat.nlink !== 1){
		throw Error('Invalid card receipt: '+receipt) }
	return JSON.parse(fs.readFileSync(record,'utf8'))
}

// All cards in an open shoot share its first date, including later
// invocations of --multi --last and retries after midnight.
const marker = '.ig-multi-open'

// Older shoots have no durable evidence of verification. A fresh comparison
// can describe one card as it exists today. Never open a session or write a
// receipt into an old shoot, whose intended number of cards is unknown.
function migrateLegacyCard(copy, source){
	if(!exists(copy)?.isDirectory()){ throw Error('Invalid card copy: '+copy) }
	const card = fs.realpathSync(copy)
	const name = path.basename(card)
	const shoot = /^- (\d{8})(?: - (.+))?$/.exec(path.basename(path.dirname(card)))
	const single = /^- \d{8}\.\d+(?: - (.+))?$/.exec(name)
	if(!single && !(shoot && /^\d{8}\.\d+$/.test(name) && name.startsWith(shoot[1]+'.'))){
		throw Error('Unknown legacy card layout: '+copy) }
	if(!source){ return null }
	const original = fs.realpathSync(source)
	if(!exists(original)?.isDirectory() || isSystemRoot(original) || inside(original,card) || inside(card,original)){
		throw Error('An independent source card is required') }
	const hash = fingerprint(original)
	if(fingerprint(card) !== hash || fingerprint(original) !== hash){
		throw Error('Legacy copy differs from the source card: '+copy) }
	return {name, hash, multi:single ? '' : 'yes', title:(single ? single[1] : shoot[2]) || ''}
}

function openShoot(cwd, suffix){
	const candidates = fs.readdirSync(cwd,{withFileTypes:true})
		.filter(e => e.isDirectory() && /^- \d{8}/.test(e.name)
			&& e.name.slice(10) === suffix && exists(path.join(cwd,e.name,marker)))
	if(candidates.length > 1){ throw Error('Multiple unfinished shoots with this title') }
	return candidates.length ? path.join(cwd,candidates[0].name) : null
}

// A previous directory may have gone offline since the last invocation.
// Never recycle its number or process the remaining cards as a whole shoot.
function checkCards(parent, title, resume, verify, closed=false){
	const names = fs.readdirSync(parent)
	const unfinished = names.find(name => name.startsWith('.ig-pending-'))
	if(unfinished && !resume){
		throw Error('Resolve the pending transfer with --resume '+path.join(parent,unfinished)) }
	const cards = new Set(names.filter(name => /^\d{8}\.\d+$/.test(name)))
	const date = path.basename(parent).slice(2,10)
	const open = path.join(parent,marker)
	const expected = closed ? names.filter(name => name.startsWith('.ig-verified-')) : fs.readdirSync(open)
	for(const id of expected){
		if((!closed && (!exists(path.join(open,id))?.isDirectory() || fs.readdirSync(path.join(open,id)).length)) ||
				!/^\.ig-verified-[a-zA-Z0-9]+$/.test(id) ||
				(!names.includes(id) && !(resume && path.basename(resume) === id.replace('verified','pending')))){
			throw Error('Expected card receipt missing: '+id) } }
	for(const name of names){
		if(!name.startsWith('.ig-verified-')){ continue }
		const receipt = path.join(parent,name)
		const card = readRecord(receipt)
		if(card.title !== title || card.multi !== 'yes' || !cards.delete(card.name) ||
				!card.name.startsWith(date+'.')){
			throw Error('Missing or inconsistent earlier card: '+receipt) }
		const dir = path.join(parent,card.name)
		if(!exists(dir)?.isDirectory() || (verify && !matches(dir,card.hash))){
			throw Error('Earlier card changed: '+dir) } }
	// A crash can publish the card just before publishing its receipt.
	// The resume path below checks that card against the source in full.
	if(resume){
		const pending = readRecord(resume)
		cards.delete(pending.name) }
	if(cards.size){ throw Error('Missing receipt for earlier card: '+[...cards].join(', ')) }
	return expected
}

// Verify an unprocessed copy without opening or closing a session. Receipts
// describe the entire copied tree, so newly generated files also cause a mismatch.
function verify(shoot){
	if(!exists(shoot)?.isDirectory()){ throw Error('Invalid shoot directory: '+shoot) }
	const dir = fs.realpathSync(shoot)
	const name = path.basename(dir)
	const single = /^- \d{8}\.\d+(?: - (.+))?$/.exec(name)
	if(single){
		const parent = path.dirname(dir)
		const records = fs.readdirSync(parent).filter(n => n.startsWith('.ig-verified-'))
			.map(n => readRecord(path.join(parent,n))).filter(r => r.name === name)
		if(records.length !== 1 || records[0].multi !== '' || records[0].title !== (single[1] || '')){
			throw Error('Expected one matching card receipt for '+name) }
		if(!matches(dir,records[0].hash)){ throw Error('Card changed since transfer: '+dir) }
		return 1 }
	const multi = /^- \d{8}(?: - (.+))?$/.exec(name)
	if(!multi){ throw Error('Unknown shoot layout: '+name) }
	if(exists(path.join(dir,marker))){ throw Error('Unfinished multi-card shoot: '+dir) }
	const expected = checkCards(dir,multi[1] || '',null,true,true)
	if(!expected.length){ throw Error('No verified cards in this shoot') }
	return expected.length
}

// The importer keeps the verified receipt names across interactive prompts.
// A new directory (even one with the same date and title) is a different shoot.
function checkSession(known, expected){
	if(known && known !== expected.slice().sort().join(',')){
		throw Error('Active shoot changed. Restore the original cards and receipts before continuing.') }
}

function finish(shoot, known, destination=path.dirname(path.resolve(shoot))){
	if(!exists(shoot)?.isDirectory()){ throw Error('Invalid shoot directory: '+shoot) }
	const parent = fs.realpathSync(shoot)
	if(path.dirname(parent) !== fs.realpathSync(destination) ||
			!/^- \d{8}(?: - .*)?$/.test(path.basename(parent)) ||
			fs.readdirSync(parent).some(n => n.startsWith('.ig-pending-'))){
		throw Error('Cannot finish this card transfer') }
	const open = path.join(parent,marker)
	if(!exists(open)?.isDirectory()){ throw Error('Invalid shoot marker: '+open) }
	// The interactive prompt can stay open indefinitely. Verify the whole
	// shoot after confirmation, including the last card, before removing
	// even the first marker. A failed check leaves the session retryable.
	const title = path.basename(parent).slice('- YYYYMMDD - '.length)
	const expected = checkCards(parent,title,null,true)
	checkSession(known, expected)
	if(!expected.length){ throw Error('No verified cards in this session') }
	for(const id of expected){ fs.rmdirSync(path.join(open,id)) }
	fs.rmdirSync(open)
}

function transfer([src, method, multi, title, resume, session, last, interactive, known]){
	if(!['native','cp','rsync'].includes(method)){ throw Error('Unsupported copy method') }
	if(!exists(src)?.isDirectory()){ throw Error('Invalid source card: '+src) }
	src = fs.realpathSync(src)
	const cwd = fs.realpathSync('.')
	if(inside(src,cwd) || isSystemRoot(src)){
		throw Error('The archive cannot be inside the card') }
	if(/[\\/\r\n]/.test(title)){ throw Error('Invalid shoot title') }
	if(process.platform === 'win32' && (/[<>:"|?*\x00-\x1f]/.test(title) || /[ .]$/.test(title))){
		throw Error('Invalid shoot title on Windows') }
	if(resume && (!exists(resume)?.isDirectory() || inside(fs.realpathSync(resume),src))){
		throw Error('Invalid pending transfer: '+resume) }
	const day = new Date()
	let date = [day.getFullYear(),day.getMonth()+1,day.getDate()].map(n=>String(n).padStart(2,'0')).join('')
	const suffix = title ? ' - '+title : ''
	let parent = cwd
	let receipts
	if(last && !multi && openShoot(cwd,suffix)){
		throw Error('An open shoot with this title requires --multi --last') }
	if(multi){
		const open = openShoot(cwd,suffix)
		// Reading the first card can fail after opening an empty session.
		// A last-card command cannot establish that the earlier card existed.
		if((last || session) && (!open || !fs.readdirSync(open).some(n => n.startsWith('.ig-verified-')))){
			throw Error('No open multi-card shoot. Check the drive and title before continuing.') }
		parent = resume ? path.dirname(fs.realpathSync(resume))
			: open || path.join(cwd,'- '+date+suffix)
		if(path.dirname(parent) !== cwd || !/^- \d{8}/.test(path.basename(parent))
				|| path.basename(parent).slice(10) !== suffix
				|| (session && session !== parent) || (open && open !== parent)){
			throw Error('Card does not belong to this shoot') }
		if(exists(parent)?.isSymbolicLink() || inside(parent,src) || (resume && !path.basename(fs.realpathSync(resume)).startsWith('.ig-pending-'))){
			throw Error('Invalid card or pending transfer') }
		date = path.basename(parent).slice(2,10)
		if(!exists(parent) && !open && !resume){ fs.mkdirSync(parent) }
		if(!exists(parent)?.isDirectory()){ throw Error('Invalid shoot directory: '+parent) }
		// Record the open session before reading even the first source file.
		const pending = path.join(parent,marker)
		if(!exists(pending)){
			if(open){ throw Error('Active shoot marker missing') }
			if(!resume && fs.readdirSync(parent).length){
				throw Error('Existing shoot is not open. Use a different title: '+parent) }
			fs.mkdirSync(pending) }
		if(!exists(pending).isDirectory()){ throw Error('Invalid shoot marker: '+pending) }
		receipts = checkCards(parent,title,resume,last || interactive)
		checkSession(known, receipts)
		if(session && !receipts.length){ throw Error('No verified cards in the active shoot') } }
	const prefix = (multi ? '' : '- ')+date+'.'
	const hash = fingerprint(src)
	let target, staging
	if(resume){
		staging = fs.realpathSync(resume)
		parent = path.dirname(staging)
		if((multi ? path.dirname(parent) : parent) !== cwd ||
				!path.basename(staging).startsWith('.ig-pending-')){
			throw Error('Invalid pending transfer: '+staging) }
		const record = readRecord(staging)
		const validName = multi ? /^\d{8}\.\d+$/.test(record.name) && record.name.startsWith(date+'.')
			: /^- \d{8}\.\d+(?: - .+)?$/.test(record.name) && record.name.replace(/^- \d{8}\.\d+/,'') === suffix
		if((record.hash !== hash && !(process.platform === 'win32' && fingerprint(src,true) === record.hash)) ||
				record.multi !== multi || record.title !== title || !validName){
			throw Error('Card or shoot does not match pending transfer') }
		target = path.join(parent,record.name)
	} else {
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
	const copy = path.join(staging,'card')
	const completed = path.join(parent,path.basename(staging).replace('.ig-pending-','.ig-verified-'))
	if(exists(completed)){ throw Error('Transfer record already exists: '+completed) }
	if(multi){
		// Record the expected receipt separately so losing both the card
		// directory and its receipt cannot look like an empty session.
		const expected = path.join(parent,marker,path.basename(completed))
		if(!exists(expected)){ fs.mkdirSync(expected) }
		if(!exists(expected).isDirectory()){ throw Error('Invalid card marker: '+expected) } }
	if(exists(target)){
		// An interruption after the directory rename but before the receipt
		// rename must not require copying the same card a second time.
		if(!resume || exists(copy) || !exists(target).isDirectory() || inside(target,src) || fingerprint(target) !== hash){
			throw Error('Destination exists: '+target) }
	} else {
		console.error('Pending transfer:', staging)
		if(exists(copy)){
			if(!exists(copy).isDirectory()){ throw Error('Invalid staging directory') }
			// A retry must never modify a file outside the private staging tree.
			for(const entry of fs.readdirSync(copy,{recursive:true,withFileTypes:true})){
				if(entry.isDirectory()){ continue }
				if(!entry.isFile() || fs.lstatSync(path.join(entry.parentPath,entry.name)).nlink !== 1){
					throw Error('Unexpected entry in staging directory: '+entry.name) } }
			// Interrupted rsync may leave unrelated partial files. Preserve
			// the failed attempt in the receipt and verify a clean tree.
			const previous = fs.mkdtempSync(path.join(staging,'.previous-'))
			fs.renameSync(copy,path.join(previous,'card')) }
		fs.mkdirSync(copy)
		if(method === 'native'){
			copyTree(src,copy)
		} else {
			const args = method === 'cp' ? ['-Rp',src+'/.',copy] : ['-art','--checksum',src+'/',copy+'/']
			execFileSync(method,args,{stdio:['ignore',2,2]}) }
		if(fingerprint(copy) !== hash || fingerprint(src) !== hash){
			throw Error('Verification failed. Keep the card and retry with --resume '+staging) }
		if(exists(target)){ throw Error('Destination exists: '+target) }
		fs.renameSync(copy,target) }
	// Retain the completed record separately from the card.
	fs.renameSync(staging,completed)
	if(known !== undefined){
		// Return the expected set from memory, never reconstruct it from
		// a directory that may have disappeared during the copy.
		console.log(multi ? [...new Set([...receipts,path.basename(completed)])].sort().join(',') : '') }
	console.log(multi ? parent : target)
}
module.exports = {migrateLegacyCard,verify,finish}
if(require.main === module){
	try {
		if(process.argv[2] === '--finish'){ finish(process.argv[3], process.argv[4], '.') }
		else { transfer(process.argv.slice(2)) }
	}
	catch(err){ console.error(err.message); process.exitCode = 1 }
}
