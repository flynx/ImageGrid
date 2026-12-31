/**********************************************************************
* 
* Base features...
*
* Features:
* 	- base
* 		map to data and images
* 	- crop
* 	- groups
* 		XXX experimental...
*
* Meta Features:
* 	- base-full
* 		combines the above features into one
*
*
*
**********************************************************************/
((typeof define)[0]=='u'?function(f){module.exports=f(require)}:define)
(function(require){ var module={} // make module AMD/node compatible...
/*********************************************************************/

var version = require('version')

var actions = require('lib/actions')
var features = require('lib/features')
var toggler = require('lib/toggler')

var data = require('imagegrid/data')
var images = require('imagegrid/images')

var core = require('features/core')



/*********************************************************************/

// Merge indexi into the first/base...
//
//	merge(base, ...)
//		-> res
//
// res format:
// 	{
// 		base: <index>,
//
// 		// sparse array (optional)...
// 		conflicts: [
// 			...
// 			// conflict objects are at positions corresponding to its 
// 			// input index in the arguments....
// 			// for format see: Data's .join(..)
// 			<conflict-object>,
// 			...
// 		],
// 	}
//
var merge =
module.merge = 
function(base, ...others){
	// XXX get deconfliction mode...
	// XXX
	var res = { base }
	var i = 0
	for(var other of others){
		i++
		// merge data...
		base.data.join(other.data)
		// deconflict...
		// NOTE: .data.join(..) deconflicts data internally, we need to keep 
		// 		the deconflicted GIDs in sync with .images...
		var changes = base.data.deconfliction
		if(changes){
			res.conflicts ??= []
			res.conflicts[i] = changes
			delete base.data.deconfliction }
		// merge images...
		base.images.join(other.images, changes, true) }
	return res }



//---------------------------------------------------------------------
	
// Avoid merging every sparse ribbon when the global edge is already visible.
// Crops and collapsed groups may hide it, requiring a loaded-only lookup.
var visibleEdge = function(data, edge){
	var i = edge == 0 ? 0 : data.order.length - 1
	for(var ribbon of data.ribbon_order){
		var gid = data.ribbons[ribbon][i]
		if(gid != null){
			return gid } }
	return data.getImage(edge, 'loaded') }


// XXX split this into read and write actions...
var BaseActions = 
module.BaseActions = 
actions.Actions({
	config: {
		// XXX should this be here???
		// 		...where should this be stored???
		version: version.version 
			|| '4.0.0a',

		'default-direction': 'right',

		// Number of steps to change default direction...
		//
		// see .direction for details...
		'steps-to-change-direction': 3,
		// If true, shift up/down will count as a left/right move...
		//
		// see .direction for details...
		'shifts-affect-direction': 'on',

		// Determines the image selection mode when focusing or moving 
		// between ribbons...
		//
		// supported modes:
		//
		// XXX should this be here???
		'ribbon-focus-modes': [
			'order',	// select image closest to current in order
			'first',	// select first image
			'last',		// select last image
		],
		'ribbon-focus-mode': 'order',

	},


	get version(){
		return version.version 
			|| '4.0.0a' },

	// basic state...
	// NOTE: the setters in the following use the appropriate actions
	// 		so to avoid recursion do not use these in the specific 
	// 		actions...
	
	// Data...
	get data(){ 
		return (this.__data = this.__data || data.Data()) },
	set data(value){ 
		this.__data = value },

	get length(){
		return this.data.length },
	
	// Base ribbon...
	get base(){
		return this.data.base },
	set base(value){
		this.setBaseRibbon(value) },

	// Current image...
	get current(){
		return this.data.current },
	set current(value){
		this.focusImage(value) },

	// Current ribbon...
	get current_ribbon(){
		return this.data.getRibbon() },
	set current_ribbon(value){
		this.focusRibbon(value) },

	// Default direction...
	//
	// The system delays inertial direction change -- after >N steps of 
	// movement in one direction it takes N steps to reverse the default
	// direction.
	//
	// This can be 'left' or 'right', other values are ignored.
	//
	// Assigning '!' to this is the same as assigning (repeating) the 
	// last assigned value again.
	//
	// Assigning 'left!' or 'right!' ('!' appended) will reset the counter
	// and force direction change.
	//
	// Configuration:
	// 	.config['steps-to-change-direction']
	// 		Sets the number of steps to change direction (N)
	//
	//	.config['shifts-affect-direction']
	//		If 'on', add last direction change before vertical shift to 
	//		direction counter (N)
	//		This makes the direction change after several shifts up/down
	//		"backwards" a bit faster.
	//
	__direction: null,
	__direction_last: null,
	get direction(){
		return this.__direction == null ? 
			(this.config['default-direction'] || 'right') 
			: this.__direction[0] },
	set direction(value){
		value = value.trim()
		// test input value...
		if(!/^(left!?|right!?|!)$/.test(value)){
			throw new Error('.direction: unexpected value:', value) }
		// value is '!' -> repeat last direction...
		value = value == '!' ? 
			this.__direction_last 
				|| (this.__direction || [])[0] 
				|| this.config['default-direction'] 
				|| 'right'
			: value

		var steps = this.direction_change_steps
		var direction = this.__direction || new Array(steps)

		// normalize length...
		direction = direction.length > steps ? 
			direction.slice(0, steps) 
			: direction

		// value ends with '!' -> force direction change...
		direction = (value.endsWith('!') 
				&& direction[0] != value.slice(0, -1)) ? 
			new Array(steps)
			: direction

		// normalize value...
		value = this.__direction_last = 
			value.endsWith('!') ? value.slice(0, -1) : value

		// update direction...
		this.__direction =
				// fill empty state...
				direction[0] == null ?
					direction.fill(value)
				// update direction...
				: direction[0] == value ?
					direction
						.concat([value])
						.slice(-steps)
				// reset direction...
				: direction.length == 1 ?
					(new Array(steps)).fill(value)
				// step in the opposite direction...
				: direction.slice(0, -1) },
	// NOTE: these are set-up as props to enable dynamic customization...
	// XXX not sure this is a good way to go...
	get direction_change_steps(){
		return this.config['steps-to-change-direction'] },
	set direction_change_steps(value){
		this.config['steps-to-change-direction'] = value },

	// Helpers...
	//
	merge: merge,


	// Consistency checking...
	//
	imageNameConflicts: ['- File/',
		core.doc`Get images with conflicting names...

			Check current index for name conflicts...
			.imageNameConflicts()
				-> conflicts
				-> false

		Format:
			{
				// gid name matches...
				conflicts: {
					// NOTE: each list contains all the matches including 
					// 		the conflicts key it was accessed via.
					gid: [gid, gid, ...],
					...
				},

				// maximum number of name repetitions...
				max_repetitions: number,
			}

		If there are no conflicts this will return false.
		`,
		function(){
			// build name index...
			var conflicts = {}
			var max = 0
			var names = {}
			//var gids = []
			this.images
				.forEach(function(gid, data){
					var name = data.name || gid
					var gids

					var n = names[name] = names[name] || []
					n.push(gid)

					// build the conflict set...
					if(n.length > 1){
						conflicts[gid] = n
						n.forEach(function(g){ conflicts[g] = n })
						max = Math.max(max, n.length) } })


			// list only the conflicting gids...
			//return gids.length > 0 ? 
			return Object.keys(conflicts).length > 0 ? 
				{
					conflicts: conflicts,
					max_repetitions: max,
				}
				: false }],


	// Settings...
	//
	toggleRibbonFocusMode : ['Interface/Ribbon focus mode',
		core.makeConfigToggler('ribbon-focus-mode', 
			function(){ return this.config['ribbon-focus-modes'] })],


	// basic life-cycle actions...
	//
	// XXX do we need to call .syncTags(..) here???
	// XXX need to .markChanged('all') if data version is changed...
	// 		...not too clear how to detect this change -- currently 
	// 		.Data(..) does not report this...
	load: ['- File|Interface/',
		core.doc`Load state...
		
		Loading is done in two stages:
			- A cleanup stage (pre)
				In most cases nothing is needed on this stage because 
				the base .load(..) will call .clear()
			- the load stage (post)
				This is where all the loading should be handled in most 
				situations.
		`,
		{journal: true},
		function(d){
			return function(){
				if(d.images){
					this.images = d.images instanceof images.Images ? 
						d.images 
						: images.Images(d.images) }
				if(d.data){
					this.data = d.data instanceof data.Data ? 
						d.data 
						: data.Data(d.data) } } }],

	// XXX should this clear or load empty???
	// XXX should this accept args and clear specific stuff (a-la data.clear(..))???
	clear: ['File/Clear',
		{journal: true},
		function(){
			//this.data = null
			//this.images = null
			this.data = new data.DataWithTags()
			this.images = new images.Images() }],

	// NOTE: for complete isolation it is best to completely copy the 
	// 		.config...
	clone: ['- File/',
		function(full){ return function(res){
			if(this.data){
				res.data = this.data.clone() } 
			if(this.images){
				res.images = this.images.clone() } } }],

	dataFromURLs: ['- File/',
		function(lst, base){
			var imgs = images.Images.fromArray(lst, base)
			return {
				images: imgs,
				data: data.Data.fromArray(imgs.keys()),
			} }],

	// XXX should this be here???
	// XXX should this use .load(..)
	// 		...note if we use this it breaks, need to rethink...
	loadURLs: ['- File/Load a URL list',
		{journal: true},
		function(lst, base){ this.load(this.dataFromURLs(lst, base)) }],

	// XXX not sure about the instanceof check below...
	json: ['- File/Dump state as JSON object',
		core.doc`Dump state as JSON object

			Dump current state...
			.json()
			.json('current')
				-> json

			Dump base state...
			.json('base')
				-> json

			Dump full state...
			.json('full')
				-> json

		The modes are defined here very broadly by design:
			current		- the current view only
			base		- the base state, all data needed to restore after
							a reload. This does not have to preserve 
							volatile/temporary context.
			full		- full state, all the data to reload the full 
							current view without losing any context

		The base action ignores the modes but extending actions may/should
		interpret them as needed.. 
		(see: .getHandlerDocStr('json') for details)

		Extending features may define additional modes.


		This will collect JSON data from every available attribute supporting
		the .json() method.
		Attributes starting with '_' will be ignored.

		`,
		function(mode){
			return function(res){
				for(var k in this){
					if(!k.startsWith('_') 
							&& this[k] != null 
							// XXX HACK? ...this feels wrong...
							&& !(this[k] instanceof this.constructor)
							&& this[k].json != null){
						res[k] = this[k].json() } } } }],

	getImagePath: ['- System/',
		function(gid, type){
			gid = this.data.getImage(gid)
			var img = this.images[gid]
			return img == null ?
				null
				: this.images.getImagePath(gid, this.location.path) }],
	replaceGID: ['- System/Replace image gid',
		{journal: true},
		function(from, to){
			from = this.data.getImage(from)
			// data...
			var res = this.data.replaceGID(from, to)
			if(res == null){
				return }
			// images...
			this.images 
				&& this.images.replaceGID(from, to) }],

	
	// basic navigation...
	//
	focusImage: ['- Navigate/Focus image',
		core.doc`Focus image...

			Focus current image...
			.focusImage()
			.focusImage('current')

			Focus next/prev image in current ribbon...
			.focusImage('next')
			.focusImage('prev')

			Focus next/prev image globally...
			.focusImage('next', 'global')
			.focusImage('prev', 'global')

			Focus image...
			.focusImage(<image>)

			Focus image at <order> in current ribbon...
			.focusImage(<image>, 'ribbon')

			Focus image at <order> in specific ribbon...
			.focusImage(<image>, <ribbon>)

			Focus image globally...
			.focusImage(<image>, 'global')

			Focus image from list...
			NOTE: this takes account of list order.
			.focusImage(<image>, [ <gid>, .. ])


		In the above, <image> can be:
			<gid>		- explicit image gid
			<order>		- image order.
			'next'		- next image relative to current
			'prev'		- previous image relative to current

		<ribbon> can be ribbon gid.

		Order can be positive, zero based and counted from the left, or
		negative, -1-based and counted from the right, e.g. 0 is the 
		first image and -1 is the last.

		If given image is not present in the requested context (ribbon,
		global), this will focus on the closest image that is loaded.

			Examples:
				// focus second to last image...
				.focusImage(-2)

				// focus first image globally...
				.focusImage(0, 'global')

				// focus next image...
				.focusImage('next')

				// focus next image globally, i.e. we can jump to other
				// ribbons...
				.focusImage('next', 'global')


		NOTE: this is a simplified version of the doc, for more details see:
			.data.focusImage(..) and .data.getImage(), also note that this 
			has a slightly different signature to the above, this is done
			for simplicity...
		`,
		function(img, list){ this.data.focusImage(...arguments) }],
	// Focuses a ribbon by selecting an image in it...
	//
	// modes supported:
	// 	'order'			- focus closest image to current in order
	// 	'first'/'last'	- focus first/last image in ribbon
	// 	'visual'		- focus visually closest to current image
	//
	// NOTE: default mode is set in .config.ribbon-focus-mode
	// NOTE: this explicitly does nothing if mode is unrecognised, this
	// 		is done to add support for other custom modes...
	focusRibbon: ['- Navigate/Focus Ribbon',
		function(target, mode){
			var data = this.data
			if(data == null){
				return }
			var r = data.getRibbon(target)
			if(r == null){
				return }
			var c = data.getRibbonOrder()
			var i = data.getRibbonOrder(r)

			mode = mode 
				|| this.config['ribbon-focus-mode'] 
				|| 'order'

			// NOTE: we are not changing the direction here based on 
			// 		this.direction as swap will confuse the user...
			var direction = c < i ? 'before' : 'after'

			// closest image in order...
			if(mode == 'order'){
				var t = data.getImage(r, direction)
				// if there are no images in the requied direction, try the 
				// other way...
				t = t == null ? data.getImage(r, direction == 'before' ? 'after' : 'before') : t
			// first/last image...
			} else if(mode == 'first' || mode == 'last'){
				var t = data.getImage(mode, r)
			// unknown mode -- do nothing...
			} else {
				return }

			this.focusImage(t, r) }],
	// shorthands...
	// XXX do we reset direction on these???
	firstImage: ['Navigate/First image in current ribbon',
		core.doc`Focus first image
			
			Focus first image in current ribbon...
			.firstImage()
				
			Focus first image globally...
			.firstImage(true)
			.firstImage('global')

		Shorthand for:
			.focusImage(0)
			.focusImage(0, 'loaded')
		`,
		{mode: function(target){ 
			return this.data.getImageOrder('ribbon', target) == 0 && 'disabled' }},
		function(all){ 
			all == null ?
				this.focusImage(0, 'ribbon')
				: this.focusImage(visibleEdge(this.data, 0)) }],
	lastImage: ['Navigate/Last image in current ribbon',
		core.doc`Focus last image...

		Shorthand for:
			.focusImage(-1)
			.focusImage(-1, 'loaded')

		NOTE: this is symmetrical to .firstImage(..) see docs for that.
		`,
		{mode: function(target){ 
			return this.data.getImageOrder('ribbon', target) 
				== this.data.getImageOrder('ribbon', -1) && 'disabled' }},
		function(all){ 
			all == null ?
				this.focusImage(-1, 'ribbon')
				: this.focusImage(visibleEdge(this.data, -1)) }],
	firstGlobalImage: ['Navigate/First image globally',
		core.doc`Get first image globally...

		Shorthand for:
			.firstImage('global')
		`,
		{mode: function(){ 
			return this.current == visibleEdge(this.data, 0) && 'disabled' }},
		function(){ this.firstImage(true) }],
	lastGlobalImage: ['Navigate/Last image globally',
		core.doc`Get last image globally...

		Shorthand for:
			.lastImage('global')

		NOTE: this symmetrical to .firstGlobalImage(..) see docs for that.
		`,
		{mode: function(){ 
			return this.current == visibleEdge(this.data, -1) && 'disabled' }},
		function(){ this.lastImage(true) }],

	// XXX skip unloaded images... (groups?)
	// XXX the next two are almost identical...
	prevImage: ['Navigate/Previous image',
		core.doc`Focus previous image

		NOTE: this also modifies .direction
		NOTE: this is .symmetrical to .nextImage(..) see it for docs.
		`,
		{mode: 'firstImage'},
		function(a, mode){ 
			// keep track of traverse direction...
			this.direction = 'left'
			if(typeof(a) == typeof(123)){
				// XXX should this force direction change???
				this.focusImage(this.data.getImage('current', -a)
						// go to the first image if it's closer than s...
						|| this.data.getImage('first'))
			} else if(a instanceof Array && mode){
				mode = mode == 'ribbon' ? 'current' : mode
				this.focusImage('prev', this.data.getImages(a, mode))
			} else {
				this.focusImage('prev', a) } }],
	nextImage: ['Navigate/Next image',
		core.doc`Focus next image...

			Focus next image...
			.nextImage()

			Focus image at <offset> to the right...
			.nextImage(<offset>)

			Focus next image in <ribbon>...
			.nextImage(<ribbon>)

			Focus next image globally...
			.nextImage('global')

			Focus next image in list...
			.nextImage(list)

			Focus next image in list constrained to current ribbon...
			.nextImage(list, 'ribbon')
			.nextImage(list, <ribbon-gid>)

		NOTE: this also modifies .direction
		`,
		{mode: 'lastImage'},
		function(a, mode){ 
			// keep track of traverse direction...
			this.direction = 'right'
			if(typeof(a) == typeof(123)){
				// XXX should this force direction change???
				this.focusImage(this.data.getImage('current', a)
						// go to the first image if it's closer than s...
						|| this.data.getImage('last'))
			} else if(a instanceof Array && mode){
				mode = mode == 'ribbon' ? 'current' : mode
				this.focusImage('next', this.data.getImages(a, mode))
			} else {
				this.focusImage('next', a) } }],

	// XXX skip unloaded images... (groups?)
	// XXX the next two are almost identical...
	prevImageInOrder: ['Navigate/Previous image in order',
		function(){ 
			// NOTE: this used to be algorithmically substantially slower
			// 		than the code below but after .makeSparseImages(..)
			// 		got updated the difference is far less... 
			// 		...since I've already spent the time to write and 
			// 		debug the long version and it gives a small advantage
			// 		I'll keep it for now...
			// 		(~15-20% @ 10K images, e.g 50ms vs 80ms on average)
			//this.prevImage(this.data.getImages('loaded')) 

			var c = {}
			// get prev images for each ribbon...
			for(var r in this.data.ribbons){
				var i = this.data.getImageOrder('prev', r)
				if(i >= 0){
					c[i] = r } }
			this.prevImage(c[Math.max.apply(null, Object.keys(c))]) }],
	nextImageInOrder: ['Navigate/Next image in order',
		function(){ 
			// NOTE: this used to be algorithmically substantially slower
			// 		than the code below but after .makeSparseImages(..)
			// 		got updated the difference is far less... 
			// 		...since I've already spent the time to write and 
			// 		debug the long version and it gives a small advantage
			// 		I'll keep it for now...
			// 		(~15-20% @ 10K images)
			//this.nextImage(this.data.getImages('loaded')) 
	
			var c = {}
			// get next images for each ribbon...
			for(var r in this.data.ribbons){
				var i = this.data.getImageOrder('next', r)
				if(i >= 0){
					c[i] = r } }
			this.nextImage(c[Math.min.apply(null, Object.keys(c))]) }],

	firstRibbon: ['Navigate/First ribbon',
		{mode: function(target){ 
			return this.data.getRibbonOrder(target) == 0 && 'disabled'}},
		function(){ this.focusRibbon('first') }],
	lastRibbon: ['Navigate/Last ribbon',
		{mode: function(target){ 
			return this.data.getRibbonOrder(target) 
				== this.data.getRibbonOrder(-1) && 'disabled'}},
		function(){ this.focusRibbon('last') }],
	prevRibbon: ['Navigate/Previous ribbon',
		{mode: 'firstRibbon'}, 
		function(){ this.focusRibbon('before') }],
	nextRibbon: ['Navigate/Next ribbon',
		{mode: 'lastRibbon'},
		function(){ this.focusRibbon('after') }],
})


var Base =
module.Base = 
core.ImageGridFeatures.Feature({
	title: 'ImageGrid base',

	tag: 'base',
	depends: [
		'serialization',
	],
	suggested: [
		'sync',
		'edit',
		//'tags',
		//'sort',
		//'tasks',
	],

	actions: BaseActions,

	handlers: [
		// XXX handle 'full'???
		['prepareIndexForWrite', 
			function(res){
				// we save .current unconditionally (if it exists)...
				if(res.raw.data){
					res.index.current = res.raw.data.current }

				var changes = res.changes

				if(!changes){
					return }

				// basic sections...
				// NOTE: config is local config...
				;['config', 'data'].forEach(function(section){
					if((changes === true || changes[section]) && res.raw[section]){
						res.index[section] = res.raw[section] } })

				// images (full)...
				if(res.raw.images 
						&& (changes === true || changes.images === true)){
					res.index.images = res.raw.images

				// images-diff...
				} else if(changes && changes.images){
					var diff = res.index['images-diff'] = {}
					changes.images
						.forEach(function(gid){
							diff[gid] = res.raw.images[gid] }) } }],
		// XXX restore local .config....
		['prepareIndexForLoad',
			function(res, json, base_path){
				// build data and images...
				// XXX do we actually need to build stuff here, shouldn't
				// 		.load(..) take care of this???
				//var d = json.data
				var d = data.Data.fromJSON(json.data)

				d.current = json.current || d.current

				// In Gen1, the image records lived inside the ribbon data.
				var img = images.Images(json.images || d.images)

				// handle base-path... 
				// XXX do we actually need this???
				// 		...this is also done in 'location'
				if(base_path){
					d.base_path = base_path
					// XXX STUB remove ASAP... 
					// 		...need a real way to handle base dir, possible
					// 		approaches:
					// 			1) .base_path attr in image, set on load and 
					// 				do not save (or ignore on load)...
					// 				if exists prepend to all paths...
					// 				- more to do in view-time
					// 				+ more flexible
					// 			2) add/remove on load/save (approach below)
					// 				+ less to do in real time
					// 				- more processing on load/save
					//console.warn('STUB: setting image .base_path in .prepareIndexForLoad(..)')
					img.forEach(function(_, img){ img.base_path = base_path }) }

				res.data = d
				res.images = img }],
	],
})



//---------------------------------------------------------------------
// Edit...

// A vertical move can delete a ribbon when its last image leaves.
// Keep the affected image IDs and the ribbon layout, not a copy of the index.
// A crop has its own ribbon positions. Its journal must never replay
// those positions on the parent view, even if the image IDs match.
var editViews = new WeakMap()
function inEditView(entry){
	if(!editViews.has(entry)){
		editViews.set(entry, new WeakRef(this.data)) }
	return editViews.get(entry).deref() === this.data }

// Reinsert missing rows next to their surviving neighbours, starting
// at the destination. An imported row can sit on either side of it.
function restoredRibbonOrder(data, entry, destination){
	var layout = data.ribbon_order.slice()
	var pivot = entry.ribbons.indexOf(destination)
	if(pivot < 0){
		// A move to a new row may have emptied its source as well.
		var source = entry.sources[0][0]
		pivot = entry.ribbons.indexOf(source)
		if(!layout.includes(source)){
			layout[layout.indexOf(destination)] = source } }
	for(var step of [-1, 1]){
		for(var i = pivot + step; i >= 0 && i < entry.ribbons.length; i += step){
			var id = entry.ribbons[i]
			if(!(id in data.ribbons)){
				var anchor = layout.indexOf(entry.ribbons[i - step])
				layout.splice(step < 0 ? anchor : anchor + 1, 0, id) } } }
	return layout }

var undoVerticalShift = {
	nestedUndo: 'drop',
	undoable: function(entry){
		// The journal calls this again when undoing the action.
		if(entry.sources){
			return editViews.get(entry)?.deref() === this.data }
		var data = this.data
		var sources = new Map()
		for(var gid of data.normalizeGIDs(entry.args[0] ?? entry.current)){
			var ribbon = data.getRibbon(gid)
			if(ribbon == null){
				return false }
			if(!sources.has(ribbon)){
				sources.set(ribbon, []) }
			sources.get(ribbon).push(gid) }
		editViews.set(entry, new WeakRef(data))
		entry.sources = [...sources]
		entry.ribbons = data.ribbon_order.slice()
		entry.base = data.base
		return entry.sources.length > 0 },
	undo: function(entry){
		var data = this.data
		var destination = data.getRibbon(entry.sources[0][1][0])
		// Redo must target the same row even if an import later becomes
		// the next row or the new top/bottom of the stack.
		if(!entry.positions){
			entry.destination = destination
			entry.destinationIndex = data.ribbon_order.indexOf(destination)
			entry.destinationBase = data.base }

		var layout = restoredRibbonOrder(data, entry, destination)
		for(var [ribbon, images] of entry.sources){
			data.placeImage(images, ribbon, 'keep') }
		for(var ribbon of entry.ribbons){
			data.ribbons[ribbon] ??= [] }
		data.ribbon_order = layout.filter(id => id in data.ribbons)
		data.base = entry.base
		this.shiftImage(entry.args[0] ?? entry.current)
		this.reload && this.reload(true) },
	replay: function(entry, run){
		var data = this.data
		if(!entry.destination || editViews.get(entry)?.deref() !== data){ return run() }
		// Preserve IDs of newly created rows for later steps in a batch.
		var original = new Set(entry.ribbons)
		if(original.has(entry.destination) && data.ribbon_order.every(id => original.has(id))){
			return run() }

		// placeImage only uses the index when the move created a new row.
		var images = entry.sources.flatMap(([, ids]) => ids)
		data.placeImage(images, [entry.destination, entry.destinationIndex], 'keep')
		data.base = entry.destinationBase
		this.focusImage(entry.target)
		this.shiftImage(entry.args[0] ?? entry.current)
		this.journalPush(entry)
		this.reload && this.reload(true) },
}


// A horizontal move skips images on other ribbons. Moving back one step
// restores the visible sequence but can leave the global order changed.
var shiftHorizontally = function(offset){
	function canMove(data, target){
		var images = data.normalizeGIDs(target ?? data.current)
		return images.length > 1
			|| (images[0] != null && data.getImage(images[0], offset) != null) }

	// Saved offsets apply only to frames that existed at the time.
	// Keep later imports in their slots, including in the flat order.
	function imported(data, entry){
		var before = new Set(entry.ribbons)
		var extra = data.ribbon_order.filter(r => !before.has(r))
		return extra.length && new Set(extra.flatMap(r => data.getImages(r))) }

	function keepSlots(order, added, original){
		var i = 0
		return order.map(id => added.has(id) ? id : original[i++]) }

	function restorePositions(order, positions){
		var moved = []
		for(var pair of positions){
			var i = order.indexOf(pair[0])
			if(i >= 0){
				order.splice(i, 1)
				moved.push(pair) } }
		for(var [gid, position] of moved){
			order.splice(position, 0, gid) } }

	return [{
		mode: offset < 0 ? 'prevImage' : 'nextImage',
		undoable: function(entry){
			if(entry.positions){
				return undoVerticalShift.undoable.call(this, entry) }
			if(!canMove(this.data, entry.args[0])
					|| !undoVerticalShift.undoable.call(this, entry)){
				return false }
			var index = this.data.order_index
			entry.positions = entry.sources
				.flatMap(([, images]) => images.map(gid => [gid, index[gid]]))
				.sort((a, b) => a[1] - b[1])
			entry.sortMethod = this.data.sort_method
			return true },
		undo: function(entry){
			var data = this.data
			var order = data.order
			var added = imported(data, entry)
			var original = added ? order.filter(id => !added.has(id)) : order
			restorePositions(original, entry.positions)
			if(added){ data.order = keepSlots(order, added, original) }
			data.updateImagePositions()
			this.shiftImageOrder(entry.args[0] ?? entry.current)
			this.data.sort_method = entry.sortMethod
			undoVerticalShift.undo.call(this, entry) },
		replay: function(entry, run){
			var data = this.data
			if(editViews.get(entry)?.deref() !== data){ return run() }
			var added = imported(data, entry)
			if(!added){ return run() }
			var order = data.order.slice()
			var length = this.journal.length
			run()
			// Replay records the same move again, now with the extra
			// ribbons present. Retain its pre-import coordinate system.
			var recorded = this.journal[length]
			if(recorded?.action === entry.action){
				recorded.ribbons = entry.ribbons
				recorded.positions = entry.positions }
			data.order = keepSlots(order, added, data.order.filter(id => !added.has(id)))
			data.updateImagePositions()
			this.reload && this.reload(true) },
	}, function(target){
		if(!canMove(this.data, target)){
			return }
		if(target == null){
			this.direction = offset < 0 ? 'left' : 'right' }
		this.data.shiftImage(target, offset, 'offset')
		this.focusImage()
		this.shiftImage(target)
		this.shiftImageOrder(target) }] }


// Record a stable ribbon ID, even when called with a numeric position.
var shiftRibbonBy = function(offset, inverse){
	return [{
		mode: offset < 0 ? 'prevRibbon' : 'nextRibbon',
		undoable: function(entry){
			if(!inEditView.call(this, entry)){ return false }
			if(entry.ribbon != null){ return true }
			entry.ribbon = this.data.getRibbon(entry.args[0])
			return entry.ribbon != null && this.data.getRibbon(entry.ribbon, offset) != null },
		undo: function(entry){
			this[inverse](entry.ribbon) },
	}, function(target){
		var ribbon = this.data.getRibbon(target)
		if(ribbon != null && this.data.getRibbon(ribbon, offset) != null){
			this.data.shiftRibbon(ribbon, offset, 'offset')
			this.markChanged('data')
			this.focusImage() } }] }


// A repeated edge shortcut must neither advance focus nor consume undo.
var shiftToEdge = function(edge){
	function canMove(data, target){
		var destination = data.getRibbon(edge)
		return destination != null && data.normalizeGIDs(target ?? data.current)
			.some(function(gid){
				var source = gid != null && data.getRibbon(gid)
				return !!source && source != destination }) }

	return [{
		...undoVerticalShift,
		mode: function(target){
			return !canMove(this.data, target) && 'disabled' },
		undoable: function(entry){
			return (entry.sources || canMove(this.data, entry.args[0]))
				&& undoVerticalShift.undoable.call(this, entry) },
	}, function(target){
		if(!canMove(this.data, target)){
			return }
		var next = target == null && this.getNextFocused(this.current)
		this.shiftImageTo(target ?? this.current, edge, 'vertical')
		target == null && this.focusImage(next) }] }


var BaseEditActions = 
module.BaseEditActions = 
actions.Actions({
	config: {
	},

	// NOTE: resetting this option will clear the last direction...
	toggleShiftsAffectDirection: ['Interface/Shifts affect direction',
		{mode: 'advancedBrowseModeAction'},
		core.makeConfigToggler('shifts-affect-direction', 
			['off', 'on'],
			function(action){
				action == 'on'
					&& (delete this.__direction_last) })],


	// basic ribbon editing...
	//
	// NOTE: for all of these, current/ribbon image is a default...

	setBaseRibbon: ['Edit|Ribbon/Set base ribbon', {
		undoable: function(entry){
			if(!inEditView.call(this, entry)){ return false }
			if(entry.base != null){ return true }
			entry.base = this.base
			var ribbon = this.data.getRibbon(entry.args[0])
			return ribbon != null && ribbon != entry.base },
		undo: function(entry){
			this.setBaseRibbon(entry.base) },
		mode: function(target){
			return this.data.getRibbon(target) == this.base && 'disabled' }},
		function(target){
			var ribbon = this.data.getRibbon(target)
			if(ribbon != null && ribbon != this.base){
				this.data.setBase(ribbon)
				this.markChanged('data') } }],

	getNextFocused: ['- Image/',
		function(target='current', set_direction=true){
			var direction = this.direction == 'right' ? 'next' : 'prev'
			var cur = this.data.getImage(target)
			var next = this.data.getImage(direction)
				|| this.data.getImage(direction == 'next' ? 'prev' : 'next') 
			set_direction
				&& this.config['shifts-affect-direction'] == 'on' 
				&& (this.direction = this.direction)
			return next }],

	// NOTE: this does not retain direction information, handle individual
	// 		actions if that info is needed.
	// NOTE: to make things clean, this is triggered in action handlers 
	// 		below...
	// XXX do we need a vertical shift event??
	shiftImage: ['- Interface/Image shift (do not use directly)',
		core.Event(function(gid){
			// This is the image shift protocol root function
			//
			// Not for direct use.
		})],
	shiftImageOrder: ['- Interface/Image horizontal shift (do not use directly)',
		core.Event(function(gid){
			// This is the image shift protocol root function
			//
			// Not for direct use.
		})],

	// XXX to be used for things like mark/place and dragging...
	// XXX revise...
	// XXX undo...
	shiftImageTo: ['- Edit|Sort|Image/',
		{undoable: inEditView, undo: function(a){ this.shiftImageTo(a.args[1], a.args[0]) }},
		function(target, to, mode){ 
			this.data.shiftImage(target, to, mode) }],
	
	shiftImageUp: ['Edit|Image/Shift image up',
		core.doc`Shift image up...

		NOTE: If implicitly shifting current image (i.e. no arguments), focus
			will shift to the next or previous image in the current
			ribbon depending on current direction.
		`,
		undoVerticalShift,
		function(target){ 
			// by default we need to focus another image in the same ribbon...
			if(target == null){
				var cur = this.current
				var next = this.getNextFocused(cur)
				this.data.shiftImageUp(cur)
				this.focusImage(next)
			// if a specific target is given, just shift it...
			} else {
				this.data.shiftImageUp(target) } }],
	shiftImageDown: ['Edit|Image/Shift image down',
		core.doc`Shift image down...

		NOTE: If implicitly shifting current image (i.e. no arguments), focus
			will shift to the next or previous image in the current
			ribbon depending on current direction.
		`,
		undoVerticalShift,
		function(target){ 
			// by default we need to focus another image in the same ribbon...
			if(target == null){
				var cur = this.current
				var next = this.getNextFocused(cur)
				this.data.shiftImageDown(cur)
				this.focusImage(next)
			// if a specific target is given, just shift it...
			} else {
				this.data.shiftImageDown(target) } }],
	shiftImageUpNewRibbon: ['Edit|Image/Shift image up to a new empty ribbon',
		undoVerticalShift,
		function(target){
			this.data.newRibbon(target)
			this.shiftImageUp(target) }],
	shiftImageDownNewRibbon: ['Edit|Image/Shift image down to a new empty ribbon',
		undoVerticalShift,
		function(target){
			this.data.newRibbon(target, 'below')
			this.shiftImageDown(target) }],
	shiftImageLeft: ['Edit|Sort|Image/Shift image left',
		...shiftHorizontally(-1)],
	shiftImageRight: ['Edit|Sort|Image/Shift image right',
		...shiftHorizontally(1)],
	shiftImageToTop: ['Edit|Image/Shift image to top ribbon',
		...shiftToEdge(0)],
	shiftImageToBottom: ['Edit|Image/Shift image to bottom ribbon',
		...shiftToEdge(-1)],
		/*
		shiftImageToBase: ['Edit|Image/Shift image to base robbon',
			function(){}],
		shiftImageOneOverUp: ['Edit|Image/',
			function(){}],
		shiftImageOneOverDown: ['Edit|Image/',
			function(){}],
		//*/

	shiftRibbonUp: ['Ribbon|Edit|Sort/Shift ribbon up',
		...shiftRibbonBy(-1, 'shiftRibbonDown')],
	shiftRibbonDown: ['Ribbon|Edit|Sort/Shift ribbon down',
		...shiftRibbonBy(1, 'shiftRibbonUp')],

	// these operate on the current image...
	travelImageUp: ['Edit|Image/Travel with the current image up (Shift up and keep focus)',
		undoVerticalShift,
		function(target){
			target = target || this.current
			this.shiftImageUp(target)
			this.focusImage(target) }],
	travelImageDown: ['Edit|Image/Travel with the current image down (Shift down and keep focus)',
		undoVerticalShift,
		function(target){
			target = target || this.current
			this.shiftImageDown(target)
			this.focusImage(target) }],

	
	reverseImages: ['Edit|Sort/Reverse image order',
		{undoable: inEditView, undo: 'reverseImages'},
		function(){ this.data.reverseImages() }],
	reverseRibbons: ['Ribbon|Edit|Sort/Reverse ribbon order',
		{undoable: inEditView, undo: 'reverseRibbons'},
		function(){ this.data.reverseRibbons() }],

	// complex operations...
	// XXX need interactive mode for this...
	// 		- on init: select start/end/base
	// 		- allow user to reset/move
	// 		- on accept: run
	alignToRibbon: ['Ribbon|Edit/Align top ribbon to base',
		{journal: true},
		function(target, start, end){
			this.data = this.data.alignToRibbon(target, start, end) }],


	// merging ribbons...
	// XXX are these too powerfull??
	// 		...should the user have these or be forced to ctrl+a -> ctrl+pgdown
	mergeRibbon: ['- Edit|Ribbon/',
		core.doc`Merge ribbon up/down...

			Merge current ribbon up/down...
			.mergeRibbon('up')
			.mergeRibbon('down')

			Merge specific ribbon up/down...
			.mergeRibbon('up', ribbon)
			.mergeRibbon('down', ribbon)

		NOTE: ribbon must be a value compatible with .data.getRibbon(..)
		`,
		function(direction, ribbon){
			return this['shiftImage'+ direction.capitalize()](
				this.data.getImages(
					this.data.getRibbon(ribbon || 'current'))) }],
	mergeRibbonUp: ['Edit|Ribbon/Merge ribbon up',
		{mode: function(){ 
			return this.data.ribbon_order[0] == this.current_ribbon && 'disabled' }},
		'mergeRibbon: "up" ...'],
	mergeRibbonDown: ['Edit|Ribbon/Merge ribbon down',
		{mode: function(){ 
			return this.data.ribbon_order.slice(-1)[0] == this.current_ribbon && 'disabled' }},
		'mergeRibbon: "down" ...'],
	// XXX should this accept a list of ribbons to flatten???
	flattenRibbons: ['Edit|Ribbon/Flatten',
		{mode: function(){ 
			return this.data.ribbon_order.length <= 1 && 'disabled' }},
		function(){
			var ribbons = this.data.ribbons
			var base = this.base 
			base = base && base in ribbons ?
				base
				: this.current_ribbon
			var images = this.data.getImages('loaded')

			// update the data...
			this.data.ribbons = {
				[base]: images,
			}
			this.data.ribbon_order = [base]

			this.reload(true) }],


	// basic image editing...
	//
	// XXX correct undo???
	rotate: ['- Image|Edit/Rotate image',
		core.doc`Rotate image...

			Rotate current image clockwise...
			.rotate()
			.rotate('cw')
				-> actions

			Rotate current image counterclockwise...
			.rotate('ccw')
				-> actions

			Rotate target image clockwise...
			.rotate(target)
			.rotate(target, 'cw')
				-> actions

			Rotate target image counterclockwise...
			.rotate(target, 'ccw')
				-> actions

		NOTE: target must be .data.getImage(..) compatible, see it for docs...
		`,
		{journal: true},
		function(target, direction){
			if(arguments.length == 0){
				return this.image 
					&& this.image.orientation 
					|| 0 }
			if(target == 'cw' || target == 'ccw'){
				direction = target
				target = this.data.getImage()
			} else {
				target = this.data.getImages(target instanceof Array ? target : [target]) }
			this.images 
				&& this.images.rotateImage(target, direction || 'cw') }],
	flip: ['- Image|Edit/Flip image',
		core.doc`Flip image...
		
			Flip current image ('horizontal' is default)...
			 .flip()
			 .flip('horizontal')
			 .flip('vertical')
				-> actions
			
			 Flip target...
			 .flip(target)
			 .flip(target, 'horizontal')
			 .flip(target, 'vertical')
				-> actions
		
		NOTE: target must be .data.getImage(..) compatible, see it for docs...
		`,
		{journal: true},
		function(target, direction){
			if(target == 'vertical' || target == 'horizontal'){
				direction = target
				target = this.data.getImage()
			} else {
				target = this.data.getImages(target instanceof Array ? target : [target]) }
			this.images 
				&& this.images.flipImage(target, direction || 'horizontal') }],

	// shorthands...
	// NOTE: these are here mostly for the menus...
	rotateCW: ['Image|Edit/Rotate image clockwise', 
		{undo: 'rotateCCW'},
		function(target){ this.rotate(target, 'cw') }],
	rotateCCW: ['Image|Edit/Rotate image counterclockwise', 
		{undo: 'rotateCW'},
		function(target){ this.rotate(target, 'ccw') }],
	flipVertical: ['Image|Edit/Flip image vertically',
		{undo: 'flipVertical'},
		function(target){ this.flip(target, 'vertical') }],
	flipHorizontal: ['Image|Edit/Flip image horizontally',
		{undo: 'flipHorizontal'},
		function(target){ this.flip(target, 'horizontal') }],
})

var BaseEdit =
module.BaseEdit = 
core.ImageGridFeatures.Feature({
	title: 'ImageGrid base editor',

	tag: 'edit',
	depends: [
		'base',
		'changes',
	],

	actions: BaseEditActions,

	handlers: [
		[[
			'shiftImageTo',
			'shiftImageUp',
			'shiftImageDown',
			'shiftImageToBase',
		], 
			function(){ this.shiftImage.apply(this, [].slice(arguments, 1))}],
		['shiftImageTo.pre',
			function(a){
				var i = this.data.getImageOrder(a)
				return function(){
					// only trigger if order changed...
					i != this.data.getImageOrder(a)
						&& this.shiftImageOrder.apply(this, [].slice(arguments, 1)) } }],

		// manage changes...
		// everything changed...
		[[
			'claer',
			'loadURLs', 
		],
			function(){ this.markChanged('all') }],

		// data...
		['load',
			function(){
				this.data.version_updated
					&& this.markChanged('all') }],
		[[
			//'load',

			// NOTE: this takes care of the shiftImage* actions...
			'shiftImage',

			'reverseImages',
			'reverseRibbons',

			'alignToRibbon',

			'mergeRibbon',
			'flattenRibbons',
		], 
			function(_, target){ this.markChanged('data') }],

		// image specific...
		[[
			'rotateCW',
			'rotateCCW',
			'flipHorizontal',
			'flipVertical',
		], 
			function(_, target){ 
				this.markChanged('images', [this.data.getImage(target)]) }],
	],
})



//---------------------------------------------------------------------
// Image Group...

var ImageGroupActions =
module.ImageGroupActions = actions.Actions({
	expandGroup: ['Group/Expand group', 
		{mode: 'ungroup'}, 
		function(target){ this.data.expandGroup(target || this.current) }],
	collapseGroup: ['Group/Collapse group', {
		journal: true,
		mode: 'ungroup'}, 
		function(target){ this.data.collapseGroup(target || this.current) }],

	cropGroup: ['Crop|Group/Crop group', {
		journal: true,
		mode: 'ungroup'}, 
		function(target){ this.crop(this.data.cropGroup(target || this.current)) }],
})

var ImageGroup =
module.ImageGroup = core.ImageGridFeatures.Feature({
	title: '',

	tag: 'image-group',
	depends: [
		'base',
	],
	suggested: [
		'image-group-edit',
	],

	actions: ImageGroupActions,
})


// - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - 

var ImageEditGroupActions =
module.ImageEditGroupActions = actions.Actions({
	// grouping...
	// XXX need to tell .images about this...
	group: ['- Group|Edit/Group images', 
		{journal: true},
		function(gids, group){ this.data.group(gids, group) }],
	ungroup: ['Group|Edit/Ungroup images', 
		{journal: true},
		{mode: function(){
			return this.data.getGroup() == null && 'disabled' }},
		function(gids, group){ this.data.ungroup(gids, group) }],

	// direction can be:
	// 	'next'
	// 	'prev'
	groupTo: ['- Group|Edit/Group to', 
		{journal: true},
		function(target, direction){
			target = this.data.getImage(target)
			var other = this.data.getImage(target, direction == 'next' ? 1 : -1)
			// we are start/end of ribbon...
			if(other == null){
				return }
			// add into an existing group...
			if(this.data.isGroup(other)){
				this.group(target, other)
			// new group...
			} else {
				this.group([target, other]) } }],
	// shorthands to .groupTo(..)
	groupBack: ['Group|Edit/Group backwards', 
		{journal: true},
		function(target){ this.groupTo(target, 'prev') }],
	groupForward: ['Group|Edit/Group forwards', 
		{journal: true},
		function(target){ this.groupTo(target, 'next') }],
})

var ImageEditGroup =
module.ImageEditGroup = core.ImageGridFeatures.Feature({
	title: '',

	tag: 'image-group-edit',
	depends: [
		'image-group',
		'edit',
	],
	suggested: [
	],

	actions: ImageEditGroupActions,

	handlers: [
		[[
			'group',
			'ungroup',
			'expandGroup',
			'collapseGroup',
		], 
			function(_, target){ this.markChanged('data') }],
	],
})



//---------------------------------------------------------------------
// Crop...

var CropActions =
module.CropActions = actions.Actions({

	crop_stack: null,

	// true if current viewer is cropped...
	get cropped(){
		return this.crop_stack 
			&& this.crop_stack.length > 0 },

	clear: [function(){ 
		delete this.crop_stack }],

	// store the root crop state instead of the current view...
	//
	// modes supported:
	// 	- current	- store the current state/view
	// 	- base		- store the base state/view
	// 	- full		- store the crop stack
	//
	// XXX might need to revise the mode approach...
	// XXX add support to loading the states...
	json: [function(mode){
		mode = mode || 'current'

		return function(res){
			if(this.cropped){
				if(mode == 'base'){
					res.data = this.crop_stack[0].json()

				} else if(mode == 'full'){
					res.crop_stack = this.crop_stack.map(function(c){
						return c
							.json()
							.run(function(){
								delete this.tags }) }) } } } }],
	// load the crop stack if present...
	load: [function(state){
		return function(){
			var that = this

			if(!('crop_stack' in state)){
				return }
			// load...
			if(state.crop_stack){
				this.crop_stack = state.crop_stack
					.map(function(d){ 
						return d instanceof data.Data ? 
							d 
							: data.Data(d) })
				// merge the tags...
				this.crop_stack.forEach(function(d){ d.tags = that.data.tags })
			// remove...
			} else {
				delete this.crop_stack } } }],

	// crop...
	//
	// XXX check undo... do we actually need it???
	crop: ['Crop/Crop',
		core.doc`Crop current state and push it to the crop stack

		A crop is a copy of the data state. When a crop is made the old 
		state is pushed to the crop stack and a new state is set in it 
		its place.

		If true (flatten) is passed as the last argument the crop will 
		be flattened, i.e. ribbons will be merged.

		This is the base crop action/event, so this should be called by
		any action implementing a crop.
			
			Make a full crop...
			.crop()
			.crop(true)
				-> this

			Make a crop keeping only the list of images...
			.crop(images)
			.crop(images, true)
				-> this

			Make a crop and use the given data object...
			NOTE: data must be an instance of data.Data
			NOTE: this will overwrite data.tags with this.data.tags
			.crop(data)
				-> this

			Make a crop and use the given data object but keep data.tags...
			.crop(data, false)
				-> this

			Make a crop of this[attr] gid list...
			.crop(attr)
				-> this

			Make a crop excluding this[attr] gid list...
			.crop(!attr)
				-> this


		NOTE: this is used as a basis for all the crop operations, so 
			there is no need to bind to anything but this to handle a 
			crop unless specific action is required for a specific crop
			operation.
		NOTE: this is an in-place operation, to make a crop in a new 
			instance use .clone().crop(..)
		`,
		{undo: 'uncrop',
			getUndoState: inEditView},
		function(list, flatten){ 
			list = list || this.data.getImages()
			// gid list attr...
			list = list in this ?
				this[list]
				: list
			// reverse gid list attr...
			if(typeof(list) == typeof('str') && list[0] == '!'){
				var skip = new Set(this[list.slice(1)])
				list = this.data.order
					.filter(function(gid){
						return !skip.has(gid) }) }

			this.crop_stack = this.crop_stack || []
			this.crop_stack.push(this.data)

			if(list instanceof data.Data){
				if(flatten === false){
					list.tags = this.data.tags }

				this.data = list

			} else {
				this.data = this.data.crop(list, flatten) } }],
	uncrop: ['Crop/Uncrop',
		{mode: function(){ return this.cropped || 'disabled' }},
		function(level, restore_current, keep_crop_order){
			level = level || 1

			var cur = this.current
			var order = this.data.order

			if(this.crop_stack == null){
				return }

			var views = this.crop_stack.concat([this.data])
			// uncrop all...
			if(level == 'all'){
				this.data = this.crop_stack[0]
				this.crop_stack = []
			// get the element at level and drop the tail...
			} else {
				this.data = this.crop_stack.splice(-level, this.crop_stack.length)[0] }

			// Drop closed crops and their moves from both stacks. Otherwise
			// Redo can replay a crop's move against the parent sequence.
			var discarded = new Set(views.slice(this.crop_stack.length + 1))
			for(var key of ['journal', 'rjournal']){
				if(this[key]?.length){
					this[key] = this[key].filter(entry =>
						!discarded.has(editViews.get(entry)?.deref())) } }

			// by default set the current from the crop...
			!restore_current
				&& this.data.focusImage(cur)

			// restore order from the crop...
			if(keep_crop_order){
				this.data.order = order
				this.data.updateImagePositions() }

			// purge the stack...
			if(this.crop_stack.length == 0){
				delete this.crop_stack } }],
	uncropAll: ['Crop/Uncrop all',
		{mode: 'uncrop'},
		function(restore_current){ 
			this.uncrop('all', restore_current) }],
	// XXX see if we need to do this on this level??
	// 		...might be a good idea to do this in data...
	uncropAndKeepOrder: ['Crop|Edit/Uncrop keeping image order', {
		journal: true,
		mode: 'uncrop'}, 
		function(level, restore_current){ 
			this.uncrop(level, restore_current, true) }],
	// XXX same as uncrop but will also try and merge changes...
	// 		- the order is simple and already done above...
	// 		- I think that levels should be relative to images, the 
	// 		  only problem here is how to deal with new ribbons...
	mergeCrop: ['- Crop|Edit/Merge crop', {
		journal: true,
		mode: 'uncrop'}, 
		function(){
			// XXX
		}],

	// XXX save a crop (catalog)..
	// XXX
	
	cropBefore: ['Crop|Image/Crop current and $befor$e',
		function(image, flatten){
			image = image || this.current
			var list = this.data.getImages()
			return this.crop(list.slice(0, list.indexOf(image)+1), flatten) }],
	cropAfter: ['Crop|Image/Crop current and $after',
		function(image, flatten){
			image = image || this.current
			var list = this.data.getImages()
			return this.crop(list.slice(list.indexOf(image)), flatten) }],
	
	// XXX not sure if we actually need this...
	cropFlatten: ['Crop|Ribbon/Crop $flatten',
		{mode: function(){ 
			return this.data.ribbon_order.length <= 1 && 'disabled' }},
		function(list){ this.data.length > 0 && this.crop(list, true) }],
	cropRibbon: ['Crop|Ribbon/Crop $ribbon',
		function(ribbon, flatten){
			if(this.data.length == 0){
				return }
			if(typeof(ribbon) == typeof(true)){
				flatten = ribbon
				ribbon = null }
			ribbon = ribbon || 'current'
			this.crop(this.data.getImages(ribbon), flatten) }],
	cropOutRibbon: ['Crop|Ribbon/Crop ribbon out',
		function(ribbon, flatten){
			ribbon = ribbon || this.current_ribbon
			ribbon = ribbon instanceof Array ? ribbon : [ribbon]

			// build the crop...
			var crop = this.data.crop()
			// ribbon order...
			crop.ribbon_order = crop.ribbon_order
				.filter(function(r){ return ribbon.indexOf(r) })
			// ribbons...
			ribbon.forEach(function(r){ delete crop.ribbons[r] })
			// focus image...
			var cr = this.current_ribbon
			if(ribbon.indexOf(cr) >= 0){
				var i = this.data.getRibbonOrder(cr)
				var r = this.data.ribbon_order
					.slice(i+1)
					.concat(this.data.ribbon_order.slice(0, i))
					.filter(function(r){ return crop.ribbons[r] && crop.ribbons[r].len > 0 })
					.shift()
				crop.focusImage(
					crop.getImage(this.current, 'after', r)
						|| crop.getImage(this.current, 'before', r)) }

			this.crop(crop, flatten) }],
	cropOutRibbonsBelow: ['Crop|Ribbon/Crop out ribbons be$low',
		function(ribbon, flatten){
			if(this.data.length == 0){
				return }
			if(typeof(ribbon) == typeof(true)){
				flatten = ribbon
				ribbon = null }
			ribbon = ribbon 
				|| this.data.getRibbon()

			var data = this.data
			if(data == null){
				return }

			var that = this
			var i = data.ribbon_order.indexOf(ribbon)
			var ribbons = data.ribbon_order.slice(0, i)
			var images = ribbons
				.reduce(function(a, b){ 
						return data.getImages(a).concat(data.getImages(b)) 
					}, data.getImages(ribbon))
				.compact()

			this.crop(data.getImages(images), flatten) }],

	// XXX should this be here???
	cropTagged: ['- Tag|Crop/Crop tagged images',
		function(query, flatten){
			return this.crop(this.data.tagQuery(query), flatten) }],

	// crop edit actions...
	// XXX BUG? order does odd things...
	addToCrop: ['- Crop/',
		core.doc`Add gids to current crop...

			Place images to their positions in order in current ribbon
			.addToCrop(images)
			.addToCrop(images, 'keep', 'keep')
				-> this

			Place images at order into ribbon...
			.addToCrop(images, ribbon, order)
				-> this

			As above but place images before/after order...
			.addToCrop(images, ribbon, order, 'before')
			.addToCrop(images, ribbon, order, 'after')
				-> this
			
			Place images at order but do not touch ribbon position... (horizontal)
			.addToCrop(images, 'keep', order)
				-> this

			As above but place images before/after order...
			.addToCrop(images, 'keep', order, 'before')
			.addToCrop(images, 'keep', order, 'after')
				-> this


			Place images to ribbon but do not touch order... (vertical)
			.addToCrop(images, ribbon, 'keep')
				-> this


		NOTE: this is signature-compatible with .data.placeImage(..) but
			different in that it does not require the images to be loaded
			in the current crop...
		NOTE: this can only add gids to current crop...
		NOTE; passing this a gid of an unloaded ribbon is pointless, so 
			it is not supported.
		`,
		// NOTE: we do not need undo here as we'll not use this directly
		{
			// NOTE: this modifies the journaled arguments (.args) and 
			// 		excludes gids that are not loaded...
			getUndoState: function(d){
				var a = d.args[0] || []
				a = a instanceof Array ? a : [a]
				d.args[0] = a.filter(function(g){
					return !this.data.getImage(g, 'loaded') }.bind(this)) },
			undoable: inEditView,
			undo: 'removeFromCrop',
		},
		function(gids, ribbon, reference, mode){
			if(!this.cropped){
				return }

			gids = (gids instanceof Array ? gids : [gids])
				// filter out gids that are already loaded...
				.filter(function(g){
					return !this.data.getImage(g, 'loaded') }.bind(this))

			var r = this.data.ribbons[this.current_ribbon]
			var o = this.data.order

			// add gids to current ribbon...
			gids.forEach(function(gid){
				var i = o.indexOf(gid)
				i >= 0
					&& (r[i] = gid) })

			// place...
			;(ribbon || reference || mode)
				&& this.data.placeImage(gids, ribbon, reference, mode) }],
	removeFromCrop: ['Crop|Image/Remove from crop',
		core.doc`
		`,
		{
			mode: 'uncrop',
			undoable: inEditView,
			getUndoState: function(d){
				d.placements = this.data.getImagePositions(d.args[0]) },
			undo: function(d){ 
				(d.placements || [])
					.forEach(function(e){ 
						this.addToCrop(e[0], e[1], 'keep') }.bind(this)) },
		},
		function(gids){
			var that = this
			if(!this.cropped){
				return }

			var data = this.data
			var current = this.current
			var focus = false

			gids = arguments.length > 1 ? 
				[...arguments] 
				: gids
			gids = gids || 'current'
			gids = gids instanceof Array ? 
				gids 
				: [gids] 

			// NOTE: we are not using .data.clear(gids) here as we do not 
			// 		want to remove gids from .data.order, we'll only touch 
			// 		ribbons...
			gids
				// clear ribbons...
				.filter(function(gid){ 
					if(gid in data.ribbons){
						delete data.ribbons[gid]
						data.ribbon_order.splice(data.ribbon_order.indexOf(gid), 1)
						focus = true
						return false }
					return true })
				// clear images...
				.forEach(function(gid){
					gid = data.getImage(gid)
					delete data.ribbons[data.getRibbon(gid)][data.order.indexOf(gid)]
					if(gid == current){
						focus = true } })

			// the above may result in empty ribbons -> cleanup...
			this.data.clear('empty')

			// restore correct focus...
			focus
				&& this.focusImage(
					data.getImage(this.direction == 'left' ? 'before' : 'after')
					|| data.getImage(this.direction == 'left' ? 'after' : 'before')) }],
	// NOTE: this is undone by .removeFromCrop(..)
	removeRibbonFromCrop:['Crop|Ribbon/Remove ribbon from crop',
		core.doc`
		
		NOTE: this is a shorthand for .removeFromCrop(..) but only supports
			ribbon removal.`,
		{mode: 'uncrop',},
		function(gids){ 
			var that = this
			gids = gids || this.current_ribbon
			gids = gids == 'current' ? this.current_ribbon : gids
			gids = (gids instanceof Array ?  gids : [gids])
				.filter(function(gid){ 
					return that.data.ribbons[that.data.getRibbon(gid)] }) 
			return this.removeFromCrop(gids) }],
})


var Crop =
module.Crop = core.ImageGridFeatures.Feature({
	title: '',

	tag: 'crop',
	depends: [
		'base',
		//'cache',
	],

	actions: CropActions,

	handlers: [
		[[
			'crop',
			'uncrop',
			'removeFromCrop',
		],
			'clearCache: "view(-.*)?" "*" -- Clear view cache'],
	],
})



//---------------------------------------------------------------------
// Meta base features...

// full features base...
core.ImageGridFeatures.Feature('base-full', [
	'introspection',
	'base',
	'tags',
	'sort',
	'crop',
	'image-group',
	'tasks',
])



/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
