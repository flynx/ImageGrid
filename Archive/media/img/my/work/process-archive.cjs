// Process a shoot without editing any existing file. Run one writer per shoot.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const preview = 'preview (RAW)'
const high = 'hi-res (RAW)'
const exists = file => fs.lstatSync(file, {throwIfNoEntry:false})
function directory(dir,create=true){
	const entry = exists(dir)
	if(entry && !entry.isDirectory()){ throw Error('Expected a directory, not a link or file: '+dir) }
	if(!entry && create){ fs.mkdirSync(dir) }
	return dir
}
function numbered(name, i){
	const {name:base, ext} = path.parse(name)
	return i ? base+'_'+i+ext : name
}
function tool(cmd, args, cwd){
	try {
		return execFileSync(cmd, args, {cwd, maxBuffer:128*1024*1024, stdio:['ignore','pipe','inherit']})
	} catch(err){
		if(err.code !== 'ENOENT'){ throw err }
		throw Error(cmd === 'exiftool'
			? 'RAW extraction requires ExifTool on PATH. Use --jpeg to index camera JPEG folders instead.'
			: cmd+' is missing from PATH. Use the Viewer archive CLI for built-in resizing.', {cause:err}) }
}
// Record shoot-relative paths in the same form on every platform. Keep a
// literal backslash in a POSIX filename distinct from a directory separator.
const portable = name => name.split(path.sep).join('/')
function digest(data){
	return createHash('sha256').update(data).digest('hex')
}

// RAW files can be large. Hash in fixed-size chunks.
function fileDigest(file){
	const hash = createHash('sha256')
	const buf = Buffer.allocUnsafe(1024*1024)
	const fd = fs.openSync(file,'r')
	try {
		let n
		while((n = fs.readSync(fd,buf,0,buf.length,null)) > 0){
			hash.update(buf.subarray(0,n)) }
	} finally { fs.closeSync(fd) }
	return hash.digest('hex')
}

// Older templates left no mapping. Start with an empty map rather than
// assigning an existing JPEG to a source based on its name or pixels.
// The first successful copy or resize appends the new association.
function migratePreviewLog(log){
	const entry = exists(log)
	if(entry && (!entry.isFile() || entry.nlink !== 1)){
		throw Error('Invalid or linked preview log: '+log) }
	const previous = new Map()
	for(const line of (entry ? fs.readFileSync(log,'utf8') : '').split('\n')){
		if(!line){ continue }
		const {source, name, hash, input} = JSON.parse(line)
		if(typeof name !== 'string' || path.basename(name) !== name ||
				!name || name === '.' || name === '..' || typeof source !== 'string' || !source){
			throw Error('Invalid preview entry in '+log) }
		previous.set(portable(source),{name,hash,input}) }
	return previous
}

// Persist the association, even for two different cards with identical pixels.
// A changed source or an edited destination gets a fresh name on the next run.
function collect(root, dir, sources){
	const log = path.join(path.dirname(dir),'.imagegrid-previews.jsonl')
	const previous = migratePreviewLog(log)
	for(const src of sources){
		if(path.dirname(src) === dir){ continue }
		const source = portable(path.relative(root,src))
		const data = fs.readFileSync(src)
		const hash = digest(data)
		const old = previous.get(source)
		if(old && old.hash === hash){
			const file = path.join(dir,old.name)
			if(exists(file)?.isFile() && digest(fs.readFileSync(file)) === hash){ continue } }
		for(let i=0;;i++){
			const name = numbered(path.basename(src),i)
			const file = path.join(dir,name)
			try { fs.writeFileSync(file,data,{flag:'wx'}) }
			catch(err){ if(err.code === 'EEXIST'){ continue }; throw err }
			if(digest(fs.readFileSync(file)) !== hash){ throw Error('Copy mismatch: '+file) }
			fs.appendFileSync(log,JSON.stringify({source,name,hash})+'\n')
			break } }
}

// The shell template passed "./<shoot>" to ExifTool, which preserved that
// prefix in SourceFile. New records use paths relative to the shoot.
// Match only a known input and still verify the freshly extracted bytes.
function migrateSourceFile(root, src, recorded){
	const source = path.relative(root,src)
	if(!source || path.isAbsolute(source) || source === '..' || source.startsWith('..'+path.sep)){
		throw Error('Expected a RAW inside the shoot: '+src) }
	if(recorded === source || recorded === portable(source)){ return source }
	if(typeof recorded !== 'string' || !recorded.startsWith('./') ||
			recorded.split(/[\\/]/).includes('..')){ return null }
	const relative = path.normalize(recorded)
	if(relative === source){
		const prefix = path.basename(root)+path.sep
		if(source.startsWith(prefix) && exists(path.join(root,source.slice(prefix.length)))){
			throw Error('Ambiguous legacy SourceFile: '+recorded) }
		return source }
	if(relative !== path.join(path.basename(root),source) && path.resolve(relative) !== src){
		return null }
	if(exists(path.join(root,relative))){
		throw Error('Ambiguous legacy SourceFile: '+recorded) }
	return source
}

// Older ExifTool commands copied tags differently, including XMP. Recreate
// that result in the private directory before accepting a legacy JPEG.
function legacyPreviewHash(tmp, src, bytes){
	const file = path.join(tmp,'legacy.jpg')
	fs.writeFileSync(file,bytes,{flag:'wx'})
	tool('exiftool',['-FileModifyDate<DateTimeOriginal','-addtagsfromfile','@',
		'-srcfile','legacy.jpg','-all>all','-xmp','-overwrite_original',src],tmp)
	return fileDigest(file)
}

// Select one basename for both outputs. Existing files of unknown origin
// (including imports made by older versions) must never be repurposed.
function extract(root, src, low){
	const parent = path.dirname(src)
	const base = parent === root ? root : path.dirname(parent)
	// Missing ExifTool or a RAW with no embedded JPEG must not leave
	// empty output directories in a freshly verified card copy.
	const metadata = directory(path.join(base,'metadata'),false)
	const output = directory(path.join(base,low ? high : preview),false)
	const input = fileDigest(src)
	const stem = path.parse(src).name
	const source = path.relative(root,src)
	for(let i=0;;i++){
		const name = i ? stem+'_'+i : stem
		const json = path.join(metadata,name+'.json')
		const jpg = path.join(output,name+'.jpg')
		const record = exists(json)
		let legacy = false
		if(record){
			if(!record.isFile()){ continue }
			const [info] = JSON.parse(fs.readFileSync(json,'utf8'))
			if(migrateSourceFile(root,src,info.SourceFile) !== source){ continue }
			legacy = !info.ImageGridSourceSHA256 && !info.ImageGridPreviewSHA256
			if(info.ImageGridSourceSHA256 && info.ImageGridSourceSHA256 !== input){
				throw Error('RAW source changed. Preserve the old metadata and preview before reimporting '+src) }
			if(info.ImageGridPreviewSHA256 && exists(jpg)?.isFile()){
				if(fileDigest(jpg) !== info.ImageGridPreviewSHA256){
					throw Error('Extracted preview changed: '+jpg) }
				return }
		} else if(exists(jpg) || (low && exists(path.join(base,preview,name+'.jpg')))){
			continue }
		let bytes = tool('exiftool',['-b','-JpgFromRaw',src])
		if(!bytes.length){ bytes = tool('exiftool',['-b','-PreviewImage',src]) }
		if(!bytes.length){ throw Error('No embedded JPEG preview in '+src) }
		// Copy metadata to a private intermediate file, never to an original.
		directory(metadata)
		directory(output)
		const tmp = fs.mkdtempSync(path.join(output,'.extract-'))
		try {
			const image = path.join(tmp,'image.jpg')
			fs.writeFileSync(image,bytes,{flag:'wx'})
			tool('exiftool',['-overwrite_original','-tagsFromFile',src,'-all:all','-xmp',image])
			const hash = fileDigest(image)
			if(!record){
				const info = JSON.parse(tool('exiftool',['-j','-G',src]))
				Object.assign(info[0],{SourceFile:portable(source), ImageGridSourceSHA256:input,
					ImageGridPreviewSHA256:hash})
				if(fileDigest(src) !== input){ throw Error('RAW source changed during extraction: '+src) }
				fs.writeFileSync(json,JSON.stringify(info,null,2)+'\n',{flag:'wx'})
			} else if(exists(jpg)){
				// Check legacy pairs against a new extraction before reuse.
				const actual = exists(jpg).isFile() && fileDigest(jpg)
				if(!actual || (actual !== hash && (!legacy || actual !== legacyPreviewHash(tmp,src,bytes)))){
					throw Error('Existing preview differs from RAW source: '+jpg) }
				if(fileDigest(src) !== input){ throw Error('RAW source changed during extraction: '+src) }
				return }
			fs.copyFileSync(image,jpg,fs.constants.COPYFILE_EXCL)
			const time = fs.statSync(src).mtime
			fs.utimesSync(jpg,time,time)
		} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
		return }
}

// A legacy preview with the same basename may belong to another RAW.
// Reuse only a recorded pair whose input and output still match.
async function resizeAll(folder, sharp){
	const parent = path.dirname(folder)
	const log = path.join(parent,'.imagegrid-resizes.jsonl')
	const previous = migratePreviewLog(log)
	for(const src of photos([folder])){
		const dir = directory(path.join(parent,preview))
		const source = path.basename(src)
		const input = digest(fs.readFileSync(src))
		const old = previous.get(source)
		if(old && old.input === input){
			const out = path.join(dir,old.name)
			if(exists(out)?.isFile() && digest(fs.readFileSync(out)) === old.hash){ continue } }
		let i = 0
		while(exists(path.join(dir,numbered(source,i)))){ i++ }
		const name = numbered(source,i)
		const out = path.join(dir,name)
		const tmp = fs.mkdtempSync(path.join(dir,'.resize-'))
		try {
			const image = path.join(tmp,'image.jpg')
			if(sharp){
				await sharp(src).autoOrient().resize({
					width:900, height:900, fit:'inside', withoutEnlargement:true,
				}).withMetadata({orientation:1}).jpeg({quality:90}).toFile(image)
			} else {
				tool('vips',['thumbnail',src,image+'[Q=90]','900','--size','down']) }
			if(fileDigest(src) !== input){ throw Error('Preview changed during resize: '+src) }
			const hash = digest(fs.readFileSync(image))
			fs.copyFileSync(image,out,fs.constants.COPYFILE_EXCL)
			const time = fs.statSync(src).mtime
			fs.utimesSync(out,time,time)
			fs.appendFileSync(log,JSON.stringify({source,input,name,hash})+'\n')
		} finally { fs.rmSync(tmp,{recursive:true,force:true}) } }
}

function checkTransfers(dir){
	if(exists(path.join(dir,'.ig-multi-open'))){
		throw Error('Unfinished multi-card shoot. Complete sync-flash.sh --multi --last: '+dir) }
	for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
		const file = path.join(dir,entry.name)
		if(entry.name.startsWith('.ig-pending-')){
			throw Error('Unfinished card transfer. Retry sync-flash.sh with --resume '+file) }
		if(entry.isDirectory() && !entry.name.startsWith('.')){
			checkTransfers(file) } }
}

// A retry may point at a single DCIM folder inside an unfinished shoot.
// Scanning only its children would miss the parent’s session marker.
function checkParents(root){
	for(let dir = root; dir !== path.dirname(dir); dir = path.dirname(dir)){
		if(/^\.(?:ig-|ImageGrid$)/i.test(path.basename(dir))){
			throw Error('Cannot process an index or transfer directory: '+dir) }
		if(dir !== root && exists(path.join(dir,'.ig-multi-open'))){
			throw Error('Unfinished multi-card shoot: '+dir) } }
}

function* walk(dir, match){
	for(const name of fs.readdirSync(dir).sort()){
		if(name.startsWith('.')){ continue }
		const file = path.join(dir,name)
		const entry = exists(file)
		if(entry.isDirectory()){
			if(name === match){ yield file }
			else if(![preview,high,'metadata'].includes(name)){ yield* walk(file,match) }
		} else if(!match && entry.isFile() &&
				/\.(arw|srf|sr2|cr[23w]|nef|nrw|dng|orf|raf|rw2|pef|raw|rwl|iiq|3fr|tiff?)$/i.test(name)){
			yield file } }
}
function* photos(dirs){
	for(const dir of dirs){
		for(const name of fs.readdirSync(dir).sort()){
			const file = path.join(dir,name)
			if(/\.jpe?g$/i.test(name) && exists(file).isFile()){ yield file } } }
}

// Index each camera folder in place on the working copy. A merged preview
// folder would require a second copy of every JPEG with new filenames.
function* cameraFolders(dir){
	let found = false
	for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
		const {name} = entry
		const file = path.join(dir,name)
		if(entry.isSymbolicLink() && (!name.startsWith('.') || /^\.ImageGrid$/i.test(name))){
			throw Error('Cannot index linked camera content: '+file) }
		if(name.startsWith('.')){ continue }
		if(entry.isDirectory()){
			if(![preview,high,'metadata'].includes(name)){ yield* cameraFolders(file) }
		} else if(entry.isFile() && /\.jpe?g$/i.test(name)){
			found = true } }
	if(found){ yield dir }
}

function externalIndex(dir){
	try { execFileSync('ig',['init',dir],{stdio:'inherit'}) }
	catch(err){
		if(err.code !== 'ENOENT'){ throw err }
		execFileSync('buildcache',[dir],{stdio:'inherit',env:{...process.env,PYTHONIOENCODING:'UTF-8'}}) }
}

async function main(args, options={}){
	const index = options.index || externalIndex
	let common, low, skipArchive, skipPreviews, skipCache, root, jpeg
	args = args.slice()
	while(args.length){
		const arg = args.shift()
		switch(arg){
			case '-h': case '--help':
				console.log('Usage: process-archive.sh [--jpeg | RAW_OPTIONS] [ARCHIVE_ROOT]')
				console.log('  --jpeg  Index each folder containing camera JPEGs without RAW processing')
				console.log('  RAW_OPTIONS  [-c | --common-previews RELATIVE_DIR] [-l | --low-res-previews] [--skip-archive] [--skip-previews] [--skip-cache] [--skip-all]')
				return
			case '--jpeg': jpeg = true; break
			case '-c': common = '.'; break
			case '--common-previews':
				common = args.shift()
				if(!common || common.startsWith('-') || path.win32.parse(common).root ||
						common.split(/[\\/]/).includes('..')){
					throw Error('Expected a relative preview directory inside the archive') }
				break
			case '-l': case '--low-res-previews': low = true; break
			case '--skip-archive': skipArchive = true; break
			case '--skip-previews': skipPreviews = true; break
			case '--skip-cache': skipCache = true; break
			case '--skip-all': skipArchive = skipPreviews = skipCache = true; break
			default:
				// sync-flash names shoots "- YYYYMMDD..." by default.
				if(!arg || root || (arg.startsWith('-') && !arg.startsWith('- '))){
					throw Error('Unexpected argument: '+arg) }
				root = arg } }
	if(jpeg && (common || low || skipArchive || skipPreviews || skipCache)){
		throw Error('--jpeg cannot be combined with RAW processing options') }
	// Only the original standalone RAW command defaults to the current
	// directory. A missing path in the Viewer CLI must never index the cwd.
	if(!root && (jpeg || options.index)){ throw Error('Expected a shoot directory for processing') }
	root = fs.realpathSync(root || '.')
	directory(root)
	if(skipArchive && skipPreviews && skipCache){ return }
	// Also guard a direct retry that bypasses sync-flash.sh.
	checkParents(root)
	checkTransfers(root)
	if(jpeg){
		// Check the complete list before starting the first index. An
		// unreadable second card must not look like a one-card shoot.
		const dirs = [...cameraFolders(root)]
		if(!dirs.length){ throw Error('No camera JPEG folders found in '+root) }
		for(const dir of dirs){ await index(dir) }
		console.log('Indexed camera JPEG directories: '+dirs.length)
		return }
	if(!skipArchive){
		let errors = 0
		for(const src of [...walk(root)]){
			try { extract(root,src,low) }
			catch(err){ console.error(src,err.message); errors++ } }
		if(errors){ throw Error(errors+' file(s) could not be processed. Indexing stopped.') } }
	if(!skipPreviews){
		for(const dir of walk(root,high)){ await resizeAll(dir,options.sharp) } }
	let dirs = [...walk(root,preview)]
	if(common && !skipPreviews){
		let dir = root
		for(const part of common.split(/[\\/]/)){ dir = directory(path.join(dir,part)) }
		const dest = directory(path.join(dir,preview))
		collect(root,dest,photos(dirs))
		dirs = [dest] }
	if(!skipCache){
		let indexed = 0
		for(const dir of dirs){
			if(photos([dir]).next().done){ continue }
			await index(dir)
			indexed++ }
		if(!indexed){
			console.warn('No RAW previews to index. No index was built. Open camera JPEG folders with Load images.') }
		else { console.log('Indexed preview directories: '+indexed) } }
}
module.exports = {main, checkParents, checkTransfers, migrateSourceFile, migratePreviewLog}
if(require.main === module){
	main(process.argv.slice(2)).catch(err => { console.error(err.message); process.exitCode = 1 }) }
