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

			function handleDrop(evt){
				evt.stopPropagation()
				evt.preventDefault()
				var files = Array.from(evt.dataTransfer.files)
					.filter(function(file){ return file.type.startsWith('image/') })
				if(!files.length){
					return }

				// Electron returns an empty path for in-memory files. Associate
				// FileReader results by position so duplicate names stay distinct.
				var paths = files.map(function(file){
					return webUtils ? webUtils.getPathForFile(file) : file.path })
				that.loadURLs(files.map(function(file, i){
					return paths[i] || file.name }))
				var images = that.images
				var ids = images.keys()
				files.forEach(function(file, i){
					if(paths[i]){
						return }
					var gid = ids[i]
					var reader = new FileReader()
					reader.onload = function(){
						if(that.images === images && images[gid]){
							images[gid].path = reader.result
							that.ribbons.updateImage(gid) } }
					reader.onerror = function(){
						console.error('Cannot read dropped image:', file.name, reader.error) }
					reader.readAsDataURL(file) }) }

			function handleDragOver(evt){
				evt.stopPropagation()
				evt.preventDefault()
				evt.dataTransfer.dropEffect = 'copy' }

			viewer.addEventListener('dragover', handleDragOver)
			viewer.addEventListener('drop', handleDrop)
			this.__stopDrop = function(){
				viewer.removeEventListener('dragover', handleDragOver)
				viewer.removeEventListener('drop', handleDrop) } }],
		['stop', function(){
			this.__stopDrop && this.__stopDrop()
			delete this.__stopDrop }],
	],
})




/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
