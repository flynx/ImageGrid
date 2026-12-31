/**********************************************************************
* 
*
*
**********************************************************************/
((typeof define)[0]=='u'?function(f){module.exports=f(require)}:define)
(function(require){ var module={} // make module AMD/node compatible...
/*********************************************************************/

var actions = require('lib/actions')
var features = require('lib/features')

var core = require('features/core')



/*********************************************************************/

var DragAndDrop = 
module.DragAndDrop = core.ImageGridFeatures.Feature({
	title: '',
	doc: '',

	tag: 'ui-drag-n-drop',
	depends: [
		'ui',
	],

	handlers: [
		['start', function(){
			var that = this
			var viewer = this.ribbons.viewer[0]
			var webUtils = this.runtime.electron && requirejs('electron').webUtils
			this.__stopDrop && this.__stopDrop()

			var latest
			function handleDrop(evt){
				evt.stopPropagation()
				evt.preventDefault()
				var files = Array.from(evt.dataTransfer.files)
					.filter(function(file){ return file.type.startsWith('image/') })
				if(!files.length){
					return }

				var token = latest = {}
				var paths = files.map(function(file){
					return webUtils ? webUtils.getPathForFile(file) : file.path })
				if(paths.every(Boolean)){
					return that.loadURLs(paths) }

				// Don't let the browser request a local filename from the host.
				// Keep the previous session intact until every file is readable.
				var previous = that.images
				Promise.all(files.map(function(file, i){
					return paths[i] || new Promise(function(resolve, reject){
						var reader = new FileReader()
						reader.onload = function(){ resolve(reader.result) }
						reader.onerror = reader.onabort = function(){
							reject(reader.error || new Error('Cannot read ' + file.name)) }
						reader.readAsDataURL(file) }) }))
					.then(function(urls){
						if(latest !== token || that.images !== previous){
							return }
						var session = that.dataFromURLs(files.map(function(file, i){
							return paths[i] || file.name }))
						session.images.keys().forEach(function(gid, i){
							session.images[gid].path = urls[i] })
						that.load(session) })
					.catch(function(err){
						console.error('Cannot open dropped images:', err) }) }

			function handleDragOver(evt){
				evt.stopPropagation()
				evt.preventDefault()
				evt.dataTransfer.dropEffect = 'copy' }

			viewer.addEventListener('dragover', handleDragOver)
			viewer.addEventListener('drop', handleDrop)
			this.__stopDrop = function(){
				latest = null
				viewer.removeEventListener('dragover', handleDragOver)
				viewer.removeEventListener('drop', handleDrop) } }],
		['stop', function(){
			this.__stopDrop && this.__stopDrop()
			delete this.__stopDrop }],
	],
})




/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
