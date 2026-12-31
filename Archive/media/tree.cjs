// Retain the readable layout of the original "tree -a -s" snapshots.
// This inventory checks names and sizes. It cannot verify file contents.
const fs = require('node:fs')
const path = require('node:path')
const exists = file => fs.lstatSync(file,{throwIfNoEntry:false})

function inventory(root){
	const lines = []
	let dirs = 0, files = 0
	const escape = s => s.replace(/[\x00-\x1f\x7f]/g,c => '\\'+c.charCodeAt(0).toString(8).padStart(3,'0'))
	function walk(file, name, prefix, branch){
		const stat = fs.lstatSync(file)
		const link = stat.isSymbolicLink() ? ' -> '+escape(fs.readlinkSync(file)) : ''
		lines.push(prefix+branch+'['+String(stat.size).padStart(11)+']  '+escape(name)+link)
		if(!stat.isDirectory()){ files++; return }
		dirs++
		if(branch){ prefix += branch === '└── ' ? '    ' : '│\u00a0\u00a0 ' }
		const names = fs.readdirSync(file).filter(n => !n.startsWith('.tree')).sort()
		names.forEach((n,i) => walk(path.join(file,n),n,prefix,i+1 === names.length ? '└── ' : '├── ')) }
	walk(root,'.','','')
	const count = dirs+(dirs === 1 ? ' directory, ' : ' directories, ')+files+(files === 1 ? ' file' : ' files')
	lines.push('',count,'')
	return {listing:lines.join('\n'),count}
}

function save(dir, listing, previous){
	const now = new Date()
	const two = n => String(n).padStart(2,'0')
	const stamp = now.getFullYear()+two(now.getMonth()+1)+two(now.getDate())+'-'+two(now.getHours())+two(now.getMinutes())
	let file = path.join(dir,stamp)
	for(let i=1;exists(file);i++){ file = path.join(dir,stamp+'-'+i) }
	fs.writeFileSync(file,listing,{flag:'wx'})
	// Replace each pointer only after its full contents are on disk.
	const tmp = fs.mkdtempSync(path.join(dir,'.snapshot-'))
	try {
		if(previous != null){
			fs.writeFileSync(path.join(tmp,'LAST'),previous,{flag:'wx'})
			fs.renameSync(path.join(tmp,'LAST'),path.join(dir,'LAST')) }
		fs.copyFileSync(file,path.join(tmp,'CURRENT'),fs.constants.COPYFILE_EXCL)
		fs.renameSync(path.join(tmp,'CURRENT'),path.join(dir,'CURRENT'))
	} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
	console.log('Snapshot written to '+file)
}

function main(args){
	const snapshot = args[0] === '--snapshot'
	if(snapshot){ args = args.slice(1) }
	if(['--help','-h'].includes(args[0])){
		console.log('Usage: ig archive check [--snapshot] [PATH]')
		console.log('Compare names and sizes with .tree/CURRENT. Use --snapshot to record a new baseline.')
		return }
	if(args[0] === '--'){ args = args.slice(1) }
	else if(args[0]?.startsWith('-') && !args[0].startsWith('- ')){ throw Error('Unknown option: '+args[0]) }
	if(args.length > 1){ throw Error('Expected at most one path') }
	const root = path.resolve(args[0] || '.')
	const dir = path.join(root,'.tree')
	if(!fs.lstatSync(root).isDirectory() || (exists(dir) && !exists(dir).isDirectory())){
		throw Error('Expected a real directory for the archive and .tree') }
	for(const name of ['CURRENT','LAST']){
		const stat = exists(path.join(dir,name))
		if(stat && (!stat.isFile() || stat.nlink !== 1)){ throw Error('Invalid or linked .tree/'+name) } }
	const current = path.join(dir,'CURRENT')
	const old = exists(current) ? fs.readFileSync(current,'utf8') : null
	if(snapshot && !exists(dir)){ fs.mkdirSync(dir) }
	const {listing,count} = inventory(root)
	console.log(count)
	if(old == null && !snapshot){
		throw Error('No baseline in .tree/CURRENT. Run check --snapshot to record one.') }
	if(old != null && old.replaceAll('\r\n','\n') !== listing){
		const before = old.split(/\r?\n/)
		const after = listing.split('\n')
		let shown = 0
		for(let i=0; i<Math.max(before.length,after.length) && shown<6; i++){
			if(before[i] !== after[i]){
				if(before[i] != null){ console.log('- '+before[i]) }
				if(after[i] != null){ console.log('+ '+after[i]) }
				shown++ } }
		if(!snapshot){ throw Error('Archive differs from .tree/CURRENT. Baseline retained.') }
	} else if(old != null){ console.log('Archive listing matches .tree/CURRENT') }
	if(snapshot){ save(dir,listing,old) }
}

module.exports = {main}
if(require.main === module){
	try { main(process.argv.slice(2)) }
	catch(err){ console.error(err.message); process.exitCode = 1 } }
