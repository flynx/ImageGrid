// Preflight all matches before handing a JPEG to ExifTool. Keep its default
// _original backup and never interpolate names into a shell command.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {checkParents} = require('./process-archive.cjs')
const exists = file => fs.lstatSync(file,{throwIfNoEntry:false})
const folders = dir => fs.readdirSync(dir,{withFileTypes:true})
	.filter(e => e.isDirectory() && !/^\.(?:ig-|ImageGrid$)/i.test(e.name))
	.map(e => path.join(dir,e.name))

function* matches(dir, raw){
	if(exists(path.join(dir,'.ig-multi-open'))){ throw Error('Unfinished multi-card shoot: '+dir) }
	const subdirs = folders(dir)
	for(const sub of subdirs){
		if(path.basename(sub) === 'preview'){
			const high = path.join(dir,'hi-res')
			if(exists(high)?.isSymbolicLink()){ throw Error('Linked hi-res directory: '+high) }
			const targets = exists(high)?.isDirectory() ? [sub,high] : [sub]
			const sources = raw ? [dir,...subdirs] : [dir]
			for(const folder of targets){
				for(const name of fs.readdirSync(folder)){
					const image = path.join(folder,name)
					if(!name.endsWith('.jpg') || !fs.lstatSync(image).isFile()){ continue }
					const stem = name.slice(0,-4)
					let source, first
					for(const parent of sources){
						for(const ext of raw ? ['ARW','arw'] : ['psd','PSD']){
							const file = path.join(parent,stem+'.'+ext)
							const entry = exists(file)
							if(!entry?.isFile()){ continue }
							// The same file can match both suffixes on a case-insensitive volume.
							if(first && (first.dev !== entry.dev || first.ino !== entry.ino)){
								throw Error('Missing or ambiguous source: '+image) }
							first ??= entry
							source ??= file } }
					if(!source || exists(image+'_original')){
						throw Error('Missing or ambiguous source, or existing backup: '+image) }
					yield [source,image] } } }
		yield* matches(sub,raw) }
}

function main(args,{requireRoot=false}={}){
	let raw = false
	args = args.slice()
	switch(args[0]){
		case '--help': case '-h':
			console.log('Usage: update-exif.sh [--psd|--raw] [PATH]')
			return
		case '-p': case '--psd': args.shift(); break
		case '-r': case '--raw': args.shift(); raw = true; break }
	if(args[0] === '--'){ args.shift() }
	else if(args[0]?.startsWith('-') && !args[0].startsWith('- ')){ throw Error('Unknown option: '+args[0]) }
	if(args.length > 1){ throw Error('Expected at most one path') }
	if(requireRoot && !args[0]){ throw Error('Expected an explicit archive directory') }
	const dir = path.resolve(args[0] || '.')
	if(!fs.lstatSync(dir).isDirectory()){ throw Error('Expected an archive directory: '+dir) }
	checkParents(fs.realpathSync(dir))
	const updates = [...matches(dir,raw)]
	for(const [source,image] of updates){
		execFileSync('exiftool',['-P','-tagsFromFile',source,'-EXIF:all',image],
			{stdio:['ignore','inherit','inherit']}) }
}

module.exports = {main}
if(require.main === module){
	try { main(process.argv.slice(2)) }
	catch(err){ console.error(err.message); process.exitCode = 1 } }
