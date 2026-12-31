/**********************************************************************
* 
*
*
**********************************************************************/
((typeof define)[0]=='u'?function(f){module.exports=f(require)}:define)
(function(require){ var module={} // make module AMD/node compatible...
/*********************************************************************/

module.VERSIONS = []



/*********************************************************************/

var completeData = 
module.completeData =
function(data){
	// XXX is this the right way to go???
	var that = require('imagegrid/data').Data()

	var ribbons = data.ribbons = data.ribbons || {}

	if(Object.keys(ribbons).length == 0){
		ribbons[that.newGID()] = data.order.slice() }

	data.ribbon_order = data.ribbon_order || Object.keys(ribbons)

	return data }



/*********************************************************************/

// Convert legacy Gen1 data format to Gen3 format version 2.0+
//
module.VERSIONS['2.0'] =
function(data, cmp){
	var res = {
		data: {
			version: '2.0',
			current: null,
			ribbons: [],
			order: [], 
		},
		images: {},
	}
	cmp = cmp == null ?
			function(a, b){ 
				return (res.images[a].ctime ?? 0) - (res.images[b].ctime ?? 0) }
			: cmp
	var ribbons = res.data.ribbons
	var order = res.data.order
	var images = res.images

	// position...
	res.data.current = data.position
	
	// ribbons and images...
	data.ribbons.forEach(function(input_images, i){
		var ribbon = []
		ribbons.push(ribbon)
		for(var id in input_images){
			var image = input_images[id]
			ribbon.push(id)
			order.push(id)
			images[id] = image }
		cmp 
			&& ribbon.sort(cmp) })

	cmp 
		&& order.sort(cmp)

	if(!Object.hasOwn(images, res.data.current)){
		res.data.current = order[0] }

	return res }


// Convert gen3 data to gen4 v3.0+...
//
// NOTE: this will just convert the JSON format and will not construct 
// 		the Data object...
// NOTE: this uses require('imagegrid/data').Data().newGID(..) for ribbon gid 
// 		generation...
//
module.VERSIONS['3.0'] =
function(data){
	var legacy = data.version < '2.0' && module.VERSIONS['2.0'](data)
	data = legacy ? legacy.data : data
	var model = require('imagegrid/data').Data()
	var res = {
		version: '3.0',
		current: data.current,
		order: data.order.slice(),
		ribbon_order: [],
		ribbons: {},
	}
	if(legacy){
		res.images = legacy.images }

	var keys = data.ribbon_order || Object.keys(data.ribbons)
	keys.forEach(function(k){
		var gid = Array.isArray(data.ribbons) ? model.newGID() : k
		res.ribbon_order.push(gid)
		res.ribbons[gid] = data.ribbons[k].slice()
		if(data.base != null && String(data.base) == String(k)){
			res.base = gid } })
	res.base ??= res.ribbon_order[0]
	return res }


module.VERSIONS['3.1'] =
function(data){
	var res = 
		data.version < '3.0' ? 
			module.VERSIONS['3.0'](data) 
			: data

	res.version = '3.1'

	data.tags
		&& (res.tags = { tags: data.tags })

	return res }


/* XXX template...
module.VERSIONS['3.2'] =
function(data){
	var res = 
		data.version < '3.1' ? 
			module.VERSIONS['3.1'](data) 
			: data

	res.version = '3.2'

	// XXX

	return res
}
//*/


// Get latest updater version...
//
module.getLatestUpdaterVersion = function(){
	return Object.keys(module.VERSIONS)
		.map(function(v){ return [v, parseFloat(v)] })
		.sort(function(a, b){ return a[1] - b[1]  })
		.map(function(e){ return e[0] })
		.pop() }



/*********************************************************************/

// Legacy bookmarked.json holds [GIDs, BOOKMARKS_DATA]. No schema was
// specified for the metadata inside that object. Keep it opaque, and
// reject unsupported layouts before a save can replace them with {}.
module.normalizeBookmarks = function(bookmarked=[]){
	// The original loader accepted absent or null tuple members.
	if(!Array.isArray(bookmarked) || bookmarked.length > 2){
		throw new Error('Unsupported ImageGrid bookmark format') }
	var ids = bookmarked[0] ?? []
	var metadata = bookmarked[1] ?? {}
	if(!Array.isArray(ids) || typeof metadata != 'object' || Array.isArray(metadata)){
		throw new Error('Unsupported ImageGrid bookmark format') }
	return [ids, metadata] }


// Update data (JSON) to latest version...
//
// This is the main entry point in this module.
//
// Takes any compatable JSON data version and converts it to the latest 
// format.
// NOTE: if data is already in the latest format this will return it 
// 		as-is.
module.updateData = function(data, version, clean){
	var v = version || module.getLatestUpdaterVersion()
	// Pre-release indexes used "varsion". The viewer also builds a
	// versionless order from loose images. Gen1 stored images in ribbons.
	var source = data.version ?? data.varsion
	if(source == null){
		source = Array.isArray(data.ribbons) && !data.order ? '1.0' : v }
	source = String(source).replace(/^(\d+)$/, '$1.0')
	// Gen3 2.1–2.3 retained the same ribbon layout. They changed the
	// ordering of marks and bookmarks and allowed a separate current.json
	// (legacy/ui/data.js). The index loader handles those sidecars.
	if(!['1.0', '2.0', '2.1', '2.2', '2.3', '3.0', '3.1'].includes(source) || source > v){
		throw new Error('Unsupported ImageGrid data version: '+ source) }
	data = {...data, version: source}
	delete data.varsion
	var res = source == v ?
		completeData(data)
		: module.VERSIONS[v](data)

	!clean
		&& Object.keys(data)
			.forEach(function(k){
				if(res[k] === undefined){
					res[k] = data[k] } })
	return res }



/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
