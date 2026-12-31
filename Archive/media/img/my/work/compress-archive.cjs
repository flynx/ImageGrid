// Raw originals remain in place. Do not follow links or touch staging and receipts.
const fs = require('node:fs')
const path = require('node:path')
const {pipeline} = require('node:stream/promises')
const {createGzip} = require('node:zlib')
const {execFileSync} = require('node:child_process')
const {checkParents} = require('./process-archive.cjs')

function* originals(dir, ext){
	if(fs.lstatSync(path.join(dir,'.ig-multi-open'),{throwIfNoEntry:false})){
		throw Error('Unfinished multi-card shoot: '+dir) }
	for(const item of fs.readdirSync(dir,{withFileTypes:true})){
		const file = path.join(dir,item.name)
		if(item.isDirectory() && !/^\.(?:ig-|ImageGrid$)/i.test(item.name)){
			yield* originals(file,ext) }
		else if(item.isFile() && item.name.endsWith('.'+ext)){
			yield file } }
}

// Don't leave a truncated .gz beside the original if compression fails.
// COPYFILE_EXCL also works on drives without hard links.
async function compress(file, mode){
	const dest = file + (mode === 'gzip' ? '.gz' : '.bz2')
	if(fs.lstatSync(dest,{throwIfNoEntry:false})){
		throw Error('Compressed output already exists: '+dest) }
	const before = fs.lstatSync(file)
	if(!before.isFile()){ throw Error('Expected a regular file: '+file) }
	const tmp = fs.mkdtempSync(path.join(path.dirname(file),'.ig-compress-'))
	const output = path.join(tmp,'compressed')
	try {
		if(mode === 'gzip'){
			await pipeline(fs.createReadStream(file),createGzip(),
				fs.createWriteStream(output,{flags:'wx',mode:before.mode & 0o777}))
		} else {
			const fd = fs.openSync(output,'wx',before.mode & 0o777)
			try {
				execFileSync('bzip2',['-c',file],{stdio:['ignore',fd,'inherit']})
			} finally { fs.closeSync(fd) } }
		const after = fs.lstatSync(file)
		if(['dev','ino','size','mtimeMs'].some(key => before[key] !== after[key])){
			throw Error('Original changed during compression: '+file) }
		fs.copyFileSync(output,dest,fs.constants.COPYFILE_EXCL)
		fs.utimesSync(dest,before.atime,before.mtime)
	} finally {
		fs.rmSync(tmp,{recursive:true,force:true}) }
}

async function main(args,{requireRoot=false}={}){
	let ext = 'ARW', mode = 'fs'
	args = args.slice()
	while(args.length && args[0].startsWith('-') && !args[0].startsWith('- ')){
		const arg = args.shift()
		if(arg === '--'){ break }
		switch(arg){
			case '-h': case '--help':
				console.log('Usage: compress-archive.sh [--bzip2|--gzip|-fs] [--ext EXT] [PATH]')
				return
			case '-bz': case '--bzip2': mode = 'bzip2'; break
			case '-gz': case '--gzip': mode = 'gzip'; break
			case '-fs': mode = 'fs'; break
			case '-ext': case '--ext': ext = args.shift(); break
			default: throw Error('Unknown option: '+arg) } }
	if(args.length > 1 || !ext || !/^[a-zA-Z0-9]+$/.test(ext)){ throw Error('Expected one extension and at most one path') }
	if(requireRoot && !args[0]){ throw Error('Expected an explicit archive directory') }
	const dir = path.resolve(args[0] || '.')
	if(!fs.lstatSync(dir).isDirectory()){ throw Error('Expected an archive directory: '+dir) }
	checkParents(fs.realpathSync(dir))

	for(const file of originals(dir,ext)){
		if(mode !== 'fs'){
			await compress(file,mode)
			continue }
		// Copying a card does not require the optional filesystem tools.
		const windows = process.platform === 'win32'
		const btrfs = process.platform === 'linux' && (fs.statfsSync(file).type >>> 0) === 0x9123683e
		if(!windows && !btrfs){
			console.warn('Filesystem compression unavailable on this drive. Originals retained.')
			return }
		try {
			if(windows){
				execFileSync('compact.exe',['/c','/exe:lzx',file],{stdio:['ignore','inherit','inherit']}) }
			else {
				execFileSync('btrfs',['filesystem','defragment','-czstd','-vf',file],{stdio:['ignore','inherit','inherit']}) }
		} catch(err){
			if(err.code !== 'ENOENT'){ throw err }
			console.warn('Filesystem compression tool unavailable. Originals retained.')
			return } }
}

module.exports = {main}
if(require.main === module){
	main(process.argv.slice(2)).catch(err => { console.error(err.message); process.exitCode = 1 }) }
