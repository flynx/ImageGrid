/**********************************************************************
* 
*
*
**********************************************************************/
((typeof define)[0]=='u'?function(f){module.exports=f(require)}:define)
(function(require){ var module={} // make module AMD/node compatible...
/*********************************************************************/

if(typeof(process) != 'undefined'){
	var pathlib = requirejs('path')
	var events = requirejs('events')

	var fse = requirejs('fs-extra')

	var fs = requirejs('fs')
	var Readable = requirejs('stream').Readable

	var guaranteeEvents = requirejs('guarantee-events')

} else {
	return module }

var data = require('imagegrid/data')
var images = require('imagegrid/images')

var util = require('lib/util')



/*********************************************************************/

var INDEX_DIR = '.ImageGrid'



/*********************************************************************/
// helpers...

// The hidden attribute is cosmetic. A missing or disabled Windows utility
// must never turn a completed index write into a failed import. Resolve it
// from the OS directory, never from a camera folder or an unknown PATH.
module.hideDirectory = function(dir){
	if(process.platform !== 'win32' || !process.env.SystemRoot || !fs.existsSync(dir)){ return }
	var attrib = pathlib.join(process.env.SystemRoot, 'System32', 'attrib.exe')
	requirejs('child_process').execFile(attrib, ['+h', pathlib.resolve(dir)],
		{windowsHide:true}, function(err){
			if(err){ console.warn('Could not set the hidden attribute on '+dir+': '+err.message) } }) }


// Skip nested indexes from tree...
//
var skipNested = 
module.skipNested =
function(paths, index_dir, logger){
	index_dir = index_dir || INDEX_DIR
	logger = logger && logger.push('Skipping nested')
	paths = paths
		.map(function(p){ 
			// Parent names can contain the literal text ".ImageGrid".
			return p.endsWith('/'+ index_dir) ? p.slice(0, -index_dir.length)
				: p == index_dir ? './' : p })
		.sort(function(a, b){ 
			return a.length - b.length })
	for(var i=0; i < paths.length; i++){
		var p = paths[i]
		if(p instanceof Array){
			continue }
		for(var j=i+1; j < paths.length; j++){
			if(paths[j] instanceof Array){
				continue }
			var o = paths[j].split(p)
			if(o[0] == '' && o.length > 1){
				logger && logger.emit('skipping', paths[j])
				paths[j] = [] } } }
	return paths.flat() }


// Guarantee that the 'end' and 'data' handlers will always get called 
// with all results at least once...
//
// This does two things:
// 	- every 'end' event handler will get the completion event, regardless
// 		of when it was set...
// 	- every 'data' handler will be called for every match found, again
// 		regardless of whether it was set before or after the time of 
// 		match.
//
// This prevents handlers from missing the event they are waiting for, 
// essentially making it similar to how Promise/Deferred handle their
// callbacks.
//
// Collect paths in the data handler. The end event has no arguments.
var guaranteeGlobEvents =
module.guaranteeGlobEvents =
function(glob){ 
	return guaranteeEvents('data end', glob) }

// Keep the event API for callers while treating a real directory as a
// literal cwd, even when its name contains glob metacharacters.
var gGlob =
module.gGlob = function(pattern, {cwd}={}){
	async function* matches(){
		for await(var name of fs.promises.glob(pattern, {cwd})){
			yield (cwd ? pathlib.join(cwd, name) : name).replace(/\\/g, '/') } }
	return guaranteeGlobEvents(Readable.from(matches())) }


/*********************************************************************/
// Reader...


// XXX would be nice to find a way to stop searching a sub tree as soon
// 		as a match is found.
// 		...this would be allot faster than getting the whole tree and 
// 		then pruning through like it is done now...
var listIndexes =
module.listIndexes = 
function(base, index_dir){
	var pattern = '**/'+ (index_dir || INDEX_DIR)
	return fse.existsSync(base) ?
		gGlob(pattern, {cwd: base})
		: gGlob(base +'/'+ pattern) }


// NOTE: this is similar to listIndexes(..) but will return a promise and
// 		skip all non-loadable nested indexes...
var getIndexes =
module.getIndexes = 
function(base, index_dir, logger){
	logger = logger 
		&& logger.push('Searching')
	return new Promise(function(resolve, reject){
		var paths = []
		listIndexes(base, index_dir)
			.on('error', function(err){
				reject(err) })
			.on('data', function(path){
				logger 
					&& logger.emit('found', path) 
				paths.push(path) })
			.on('end', function(){
				// skip nested indexes...
				resolve(
					skipNested(paths, index_dir, logger)) }) }) }


var listPreviews =
module.listPreviews = 
function(base, img_pattern){
	//return gGlob(base +'/*px/*jpg')
	return gGlob('*px/'+(img_pattern || '*')+'.jpg', {cwd: base}) }


// XXX return a promise rather than an event emitter (???)
var listJSON =
module.listJSON =
function(path, pattern){
	pattern = pattern 
		|| '*'
	path = util.normalizePath(path)
	return gGlob(pattern +'.json', {cwd: path}) }

// wrap a node style callback function into a Promise...
//
// NOTE: this is inspired by the promise module for node this stopped 
// 		working, and porting one method was simpler that trying to get
// 		to the bottom of the issue, especially with native promises...
// XXX move to someplace generic...
var denodeify = 
module.denodeify =
function(func){
	var that = this
	return function(){
		var args = [...arguments]
		return new Promise(function(resolve, reject){
			func.call(that, ...args, function(err, res){
				return err ? 
					reject(err) 
					: resolve(res) }) }) } }

var loadFile = denodeify(fse.readFile)
var ensureDir = denodeify(fse.ensureDir)


// FORMAT · keep the exact history key, including its precision. Converting
// 17 digits to Number rounds adjacent saves together. Padding old IDs with
// "000" would collide with a real save in the first millisecond.
module.migrateSaveStamp = function(stamp){
	if(typeof stamp == 'number' && !Number.isSafeInteger(stamp)){
		throw new Error('Pass the exact save timestamp as a string') }
	return stamp ? String(stamp) : stamp }


// A crash can publish a collection or comment before the root files.
// Only inspect subdirectories when there is a staging marker. Skip staging
// itself, symlinks and unrelated hidden directories.
async function hasPublishedFiles(path, entries, date){
	if(entries.some(e => e.isFile() && e.name.startsWith(date +'-')
			&& e.name.endsWith('.json'))){
		return true }
	for(var entry of entries){
		if(entry.isDirectory() && !entry.name.startsWith('.')){
			var dir = pathlib.join(path, entry.name)
			if(await hasPublishedFiles(dir, await fse.readdir(dir, {withFileTypes: true}), date)){
				return true } } }
	return false }

// Deltas after an interrupted save may depend on the missing files too.
// A marker with only staged files is harmless. Never remove it on read.
async function unfinishedSave(path, entries, from_date){
	var dates = entries.map(e => /^\.saving-(\d+)$/.exec(e.name))
		.filter(Boolean).map(match => match[1]).sort()
	for(var date of dates){
		if((!from_date || date <= from_date) && await hasPublishedFiles(path, entries, date)){
			return date } }
}

function unfinishedSaveError(path, date){
	return new Error('Unfinished save '+ date +' in '+ path
		+'. Open an earlier save and export it to a new folder.') }

// A previews-only directory can exist before a first save. Treat existing
// index files as authoritative even if this build cannot read their format.
function hasSnapshot(entries){
	return entries.some(entry => !entry.name.startsWith('.') && entry.name.endsWith('.json')) }

module.hasIndex = async function(path, index_dir=INDEX_DIR){
	try {
		return hasSnapshot(await fse.readdir(pathlib.join(path, index_dir), {withFileTypes:true}))
	} catch(err){
		if(err.code == 'ENOENT'){
			return false }
		throw err } }

// Read a literal index directory. Glob streams may silently skip a directory
// on a read error or treat brackets in a photographer's path as a pattern.
async function indexFiles(path, from_date, history=false){
	var entries = await fse.readdir(path, {withFileTypes: true})
	var pending = await unfinishedSave(path, entries, module.migrateSaveStamp(from_date))
	if(pending && !history){
		throw unfinishedSaveError(path, pending) }
	return entries.map(e => e.name)
		.filter(function(name){ return !name.startsWith('.') && name.endsWith('.json') })
		.filter(function(name){
			var stamp = pending && /^(\d+)-/.exec(name)
			return !stamp || stamp[1] < pending })
		.map(function(name){ return path +'/'+ name }) }

async function loadJSON(path){
	var data = await loadFile(util.normalizePath(path))
	try {
		return JSON.parse(data)
	} catch(err){
		err.path = path
		err.message = path +': '+ err.message
		throw err } }


// Format:
// 	{
// 		<date>: [
// 			<path>,
// 			...
// 		],
//
// 		...
//
// 		// root files -- no date...
// 		root: [
// 			<path>,
// 			...
// 		]
// 	}
//
// NOTE: this does not use the fs...
var groupByDate = 
module.groupByDate = 
function(list){
	var res = {}
	list
		.forEach(function(n){
			var b = pathlib.basename(n)
			var s = b.split(/[-.]/g).slice(0, -1)
			// no date set...
			if(s.length == 1){
				res.root = res.root 
					|| []
				res.root.push(n)
			} else {
				res[s[0]] = res[s[0]] 
					|| []
				res[s[0]].push(n) } })
	return res }



// Group file list by keyword...
//
// this will build a structure in the following format:
// 	{
// 		<keyword>: [
// 			// diff files...
// 			// NOTE: the first argument indicates 
// 			//	if this is a diff or not, used to 
// 			//	skip past the last base...
// 			[true, <filename>],
// 			...
//
// 			// base file (non-diff)
// 			[false, <filename>]
// 		],
// 		...
// 	}
//
// This is used to sequence, load and correctly merge 
// the found JSON files.
//
// NOTE: all files past the first non-diff are skipped.
// NOTE: this does not use the fs...
var groupByKeyword = 
module.groupByKeyword = 
function(list, from_date, logger){
	//logger = logger && logger.push('Grouping by keyword')

	var index = {}
	var queued = 0

	var dates = groupByDate(list)
	from_date = module.migrateSaveStamp(from_date)

	Object.keys(dates)
		.sort()
		.reverse()
		// Undated base files are considered below, only if still needed.
		.filter(function(d){ return d != 'root' && (!from_date || d <= from_date) })
		.forEach(function(d){
			dates[d]
				.sort()
				.reverse()
				.forEach(function(n){
					var b = pathlib.basename(n)
					var s = b.split(/[-.]/g).slice(0, -1)

					// <timestamp>-<keyword>[-diff].json / diff / non-diff
					// NOTE: all files without a timestamp are filtered out
					// 		by groupByDate(..) into a .root section so we 
					// 		do not need to worry about them here...
					var k = s[1]
					var d = s[2] == 'diff'

					k = d ? 
						k 
						: s.slice(1).join('-')

					// new keyword...
					if(index[k] == null){
						index[k] = [[d, n]]
						logger && logger.emit('queued', n)
						queued += 1
					// do not add anything past the latest non-diff 
					// for each keyword...
					} else if(index[k].slice(-1)[0][0] == true){
						index[k].push([d, n])
						logger && logger.emit('queued', n)
						queued += 1 } }) })
	// add base files back where needed...
	// <keyword>.json / non-diff
	;(dates.root || [])
		.forEach(function(n){
			var b = pathlib.basename(n)
			var k = b.split(/\./g)[0]
			// no diffs...
			if(index[k] == null){
				index[k] = [[false, n]]
				logger 
					&& logger.emit('queued', n)
				queued += 1
			// add root file if no base is found...
			} else if(index[k].slice(-1)[0][0] == true){
				index[k].push([false, n])
				logger 
					&& logger.emit('queued', n)
				queued += 1 } })
	// remove the flags...
	for(var k in index){
		index[k] = index[k]
			.map(function(e){ 
				return e[1] }) }
	logger 
		&& logger.emit('files-queued', queued, index)
	return index }



// Load index data listed by timestamp... 
//
// NOTE: this returns data similar to groupByDate(..) but will replace 
// 		the 'root' key with a timestamp...
// NOTE: this will include the full history. this is different to what
// 		groupByKeyword(..) does.
//
var loadSaveHistoryList =
module.loadSaveHistoryList =
async function(path, index_dir, logger){
	logger = logger && logger.push('Save history')
	path = util.normalizePath(path)
	index_dir = index_dir || INDEX_DIR

	if(pathlib.basename(path) == index_dir){
		var data = groupByDate(await indexFiles(path, null, true))
		if(data.root && data.root.length){
			var stat = await fse.stat(data.root[0])
			data[stat.birthtime.getTimeStamp()] = data.root
			delete data.root }
		return data }

	var res = {}
	var paths = await getIndexes(path, index_dir, logger)
	await Promise.all(paths.map(async function(p){
		p = util.normalizePath(p)
		res[p] = await loadSaveHistoryList(p +'/'+ index_dir, index_dir) }))
	return res }



// FORMAT · older archives can start an optional sort map
// with just a delta. Each named value replaces one complete sequence.
// The caller selects the latest base and subsequent deltas, oldest first.
// Leave the input and timestamp keys intact for earlier history views.
module.migrateSortMap = function(parts){
	var orders = new Map()
	for(var part of parts){
		for(var [title, sequence] of Object.entries(part)){
			orders.set(title, sequence) } }
	// A user-supplied title such as "__proto__" is also a literal key.
	return Object.fromEntries(orders) }


// Load index(s)...
//
//	Load path (use default INDEX_DIR)...
//	loadIndex(path)
//	loadIndex(path, logger)
//		-> data
//
//	Load path with custom index_dir...
//	loadIndex(path, index_dir, logger)
//		-> data
//
//	Load from date...
//	loadIndex(path, index_dir, from_date, logger)
//		-> data
//
//	Load path as-is (do not search for index dir)...
//	loadIndex(path, false)
//	loadIndex(path, false, logger)
//		-> data
//
//	loadIndex(path, false, from_date, logger)
//		-> data
//
//
// Procedure:
// 	- locate indexes in path given
// 	- per each index
// 		- get all .json files
// 		- get and load latest base file per keyword
// 		- merge all later than loaded base diff files per keyword
//
// Merging is done by copying the key-value pairs from diff to the
// resulting object.
//
//
// Index format (input):
// 	<index-dir>/
// 		+- [<timestamp>-]<keyword>[-diff].json
// 		+- ...
//
//
// Output format:
// 	{
// 		// one per index found...
// 		<path>/<sub-path>: {
// 			<keyword>: <kw-data>,
// 			...
// 		},
// 		...
// 	}
//
//
// Events emitted on logger if passed:
// 	- path <path>				- path currently being processed
// 	- files-found <n> <files>	- number and list of files found (XXX do we need this?)
// 	- queued <path>				- json file path queued for loading
// 	- files-queued <n> <queue>	- number of files queued and index (XXX do we need this?)
// 	- loaded <keyword> <path>	- done loading json file path
// 	- loaded <keyword>-diff <path>	
// 								- done loading json file path (diff file)
// 	- index <path> <data>		- done loading index at path
// 	- error <err>				- an error occurred...
//
//
//
// NOTE: this is fairly generic and does not care about the type of data
// 		or it's format as long as it's JSON and the file names comply
// 		with the scheme above...
// NOTE: this only loads the JSON data and does not import or process 
// 		anything...
//
// XXX need to do better error handling -- stop when an error is not recoverable...
// XXX really overcomplicated, mostly due to promises...
// 		...see if this can be split into more generic 
// 		sections...
// XXX change path handling:
// 		1) explicit index -- ends with INDEX_DIR (works)
// 			-> load directly...
// 		2) implicit index -- path contains INDEX_DIR (works)
// 			-> append INDEX_DIR and (1)...
// 		3) path is a pattern (contains glob wildcards) (works)
// 			-> search + load
// 		4) non of the above...
// 			a) error
// 			b) append '**' (current behavior)
// 			...(a) seems more logical...
// XXX do a task version...
var loadIndex =
module.loadIndex = 
async function(path, index_dir, from_date, logger){
	logger = logger 
		&& logger.push('Index')

	path = util.normalizePath(path)

	if(index_dir 
			&& index_dir.emit != null){
		logger = index_dir
		index_dir = from_date = null

	} else if(from_date 
			&& from_date.emit != null){
		logger = from_date
		from_date = null }
	//index_dir = index_dir || INDEX_DIR
	index_dir = index_dir === false ? 
		index_dir 
		: (index_dir 
			|| INDEX_DIR)

	try {
		// An explicit path may also be a collection or comments directory.
		if(!index_dir || path == index_dir || path.endsWith('/'+ index_dir)){
			logger && logger.emit('path', path)
			var files = await indexFiles(path, from_date)
			var index = groupByKeyword(files, from_date, logger)
			var data = {}
			await Promise.all(Object.keys(index).map(async function(keyword){
				// Read in parallel, apply in chronological order. A bad delta
				// invalidates the entire result, including later deltas.
				var names = index[keyword].slice().reverse()
				// Older versions could start optional sort maps with a
				// delta. Each entry holds a complete named sequence.
				var sortMap = keyword == 'sort_order' || keyword == 'sort_cache'
				if(!sortMap && /-diff\.json$/.test(names[0])){
					throw new Error('Missing base snapshot for '+ names[0]) }
				var parts = await Promise.all(names.map(loadJSON))
				// JSON null, arrays and scalars parse successfully. They cannot
				// stand in for an image map, layout or a patch to a map.
				if(sortMap || keyword == 'data' || keyword == 'images' || parts.length > 1){
					for(var [i, part] of parts.entries()){
						if(!part || typeof part != 'object' || Array.isArray(part)){
							throw new Error('Expected an object in '+ names[i]) } } }
				var base = sortMap ? module.migrateSortMap(parts) : parts[0]
				logger && logger.emit('loaded', keyword, names[0])
				for(var i = 1; i < parts.length; i++){
					if(!sortMap){ Object.assign(base, parts[i]) }
					logger && logger.emit('loaded', keyword+'-diff', names[i]) }
				data[keyword] = base }))
			logger && logger.emit('index', path, data)
			return { [path]: data } }

		var paths = fse.existsSync(path +'/'+ index_dir) ?
			[path] : await getIndexes(path, index_dir, logger)
		var res = {}
		await Promise.all(paths.map(async function(p){
			p = util.normalizePath(p)
			var dir = p +'/'+ index_dir
			var loaded = await loadIndex(dir, index_dir, from_date, logger)
			res[p] = loaded[dir] }))
		return res
	} catch(err){
		logger && logger.emit('error', err)
		throw err } }


// get/populate the previews...
//
// format:
// 	{
// 		<index-base>: {
// 			<gid>: {
// 				<resolution>: <local-path>,
// 				...
// 			},
// 			...
// 		},
// 		...
// 	}
//
// XXX should this be compatible with loadIndex(..) data???
// XXX handle errors....
var loadPreviews =
module.loadPreviews =
function(base, pattern, previews, index_dir, absolute_path){
	previews = previews 
		|| {}
	index_dir = index_dir 
		|| INDEX_DIR
	base = util.normalizePath(base)
	pattern = pattern 
		|| '*'

	// we got an explicit index....
	if(pathlib.basename(base) == index_dir){
		return new Promise(function(resolve, reject){
			if(!(base in previews)){
				previews[base] = {} }
			var images = previews[base]
			listPreviews(base, pattern)
				.on('error', reject)
				// preview name syntax:
				// 	<res>px/<gid> - <orig-filename>.jpg
				.on('data', function(path){
					// get the data we need...
					var gid = pathlib.basename(path).split(' - ')[0]
					var res = pathlib.basename(pathlib.dirname(path))
					// build the structure if it does not exist...
					if(!(gid in images)){
						images[gid] = {} }
					if(images[gid].preview == null){
						images[gid].preview = {} }
					// add a preview...
					// NOTE: this will overwrite a previews if they are found in
					// 		several locations...
					images[gid].preview[res] =
						util.normalizePath(index_dir +'/'+ pathlib.relative(base, path)) })
				.on('end', function(){
					resolve(previews) }) })
	// find all sub indexes...
	} else {
		return new Promise(function(resolve, reject){
			var queue = []
			listIndexes(base, index_dir)
				.on('error', reject)
				.on('data', function(base){
					queue.push(base) })
				.on('end', function(){
					Promise.all(queue.map(function(base){
						return loadPreviews(base, pattern, previews, index_dir, absolute_path) }))
						.then(function(){
							resolve(previews) }, reject) }) }) } }


// XXX
var copyPreviews =
module.copyPreviews = 
function(){
	// XXX
}



/*********************************************************************/
// Builder...
// 	- read list
// 	- generate previews (use config)
// 	- build images/data
// 		.loadURLs(..)
// 	- write (writer)



/*********************************************************************/
// Writer...
//
// This is just like the loader, done in two stages:
// 	- format dependent de-construction (symetric to buildIndex(..))
// 	- generic writer...
//
// NOTE: for now we'll stick to the current format...

var FILENAME = '${DATE}-${KEYWORD}.${EXT}'

// The existing timestamp reader supports both seconds and milliseconds.
// Consecutive saves in a single clock tick must still have distinct names.
var lastSave = 0
module.saveTimestamp = function(){
	lastSave = Math.max(Date.now(), lastSave + 1)
	return new Date(lastSave).getTimeStamp(true) }

// Prepare every file before publishing any part of a save. Only the files
// created by this call may be rolled back, never an older snapshot.
var writeIndex =
module.writeIndex =
async function(json, path, date, filename_tpl, logger, options={}){
	logger = logger && logger.push('Index')
	path = util.normalizePath(path)
	filename_tpl = filename_tpl || FILENAME
	date = module.migrateSaveStamp(date) || module.saveTimestamp()
	if(/[\\/]/.test(date)){
		throw new Error('Invalid save date: '+ date) }

	var staging = path +'/.saving-'+ date
	var created = false
	var files = []
	var published = []
	try {
		await ensureDir(path)
		var entries = await fse.readdir(path, {withFileTypes: true})
		if(options.createOnly && hasSnapshot(entries)){
			throw new Error('An index already exists in '+ path
				+'. Use Load index to resume the edit or Export index to a new folder.') }
		var pending = await unfinishedSave(path, entries)
		if(pending){
			throw unfinishedSaveError(path, pending) }
		logger && logger.emit('path', path)
		// Local timestamps can move backwards after travel, daylight saving
		// or a clock reset. An older filename would be ignored on reopen.
		// Superseded in-flight saves may still finish as history entries.
		if(options.isCurrent && options.isCurrent()){
			for(var entry of entries){
				var stamp = /^(\d{14}(?:\d{3})?)-.*\.json$/.exec(entry.name)
				if(stamp && stamp[1] > date){
					throw new Error('A newer save '+ stamp[1] +' exists in '+ path
						+'. Check the system clock or export to a new folder.') } } }
		await fse.mkdir(staging)
		created = true

		for(var key of Object.keys(json)){
			// A collection or comments keyword includes its subdirectory.
			var parts = key.split(/[\\/]/g)
			var keyword = parts.pop()
			var name = filename_tpl
				.replace('${DATE}', date)
				.replace('${KEYWORD}', keyword)
				.replace('${EXT}', 'json')
			var file = pathlib.join(path, ...parts, name)
			var relative = pathlib.relative(path, file)
			if(relative == '..' || relative.startsWith('..'+ pathlib.sep)
					|| pathlib.isAbsolute(relative)){
				throw new Error('Invalid index file path: '+ file) }
			await ensureDir(pathlib.dirname(file))
			if(await fse.pathExists(file)){
				var stat = await fse.lstat(file)
				throw Object.assign(new Error('Index destination exists: '+ file),
					{code: stat.isDirectory() ? 'EISDIR' : 'EEXIST', path: file}) }

			logger && logger.emit('queued', file)
			await fse.writeFile(pathlib.join(staging, String(files.length)),
				JSON.stringify(json[key]), 'utf8')
				.catch(function(err){
					err.message = file +': '+ err.message
					throw err })
			files.push(file) }

		for(var i = 0; i < files.length; i++){
			await fse.move(pathlib.join(staging, String(i)), files[i])
			published.push(files[i]) }

		await fse.rmdir(staging)
		created = false
		if(logger){
			files.forEach(function(file){ logger.emit('written', file) })
			logger.emit('done', files) }
	} catch(err){
		if(created){
			try {
				for(var file of published){
					await fse.unlink(file) }
				await fse.remove(staging)
			} catch(cleanup){
				// Leave any staging directory visible to the recovery check.
				err.message += '; could not roll back: '+ cleanup.message } }
		logger && logger.emit('error', err)
		throw err } }



/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
