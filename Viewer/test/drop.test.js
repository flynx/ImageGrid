const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {DragAndDrop} = load('features/ui-drag-n-drop')
const {Images} = load('imagegrid/images')

test('a mixed drop preserves order, repeated names and the current session', async t => {
	const readers = []
	const previous = global.FileReader
	t.after(() => {global.FileReader = previous})
	global.FileReader = class {
		readAsDataURL(file){readers.push(this)}
	}
	const viewer = new EventTarget()
	const flush = () => new Promise(resolve => setImmediate(resolve))
	const context = {
		runtime:{browser:true},
		ribbons:{viewer:[viewer]},
		dataFromURLs(paths){return {images: Images.fromArray(paths)}},
		load(session){this.images = session.images},
		loadURLs(paths){this.images = Images.fromArray(paths)},
	}
	const start = DragAndDrop.handlers.find(([name]) => name === 'start')[1]
	const stop = DragAndDrop.handlers.find(([name]) => name === 'stop')[1]
	function drop(...files){
		const event = new Event('drop', {cancelable:true})
		event.dataTransfer = {files}
		viewer.dispatchEvent(event)
	}
	start.call(context)
	start.call(context)
	const image = {name:'Фото A.jpg', type:'image/jpeg'}
	drop({type:'text/plain'})
	assert.equal(context.images, undefined)
	drop(image, {...image,path:'/card/real.jpg'}, image)
	assert.equal(readers.length, 2)
	readers[1].result = 'data:image/jpeg;base64,QQ=='
	readers[1].onload()
	await flush()
	assert.equal(context.images, undefined)
	readers[0].result = 'data:image/jpeg;base64,Qg=='
	readers[0].onload()
	await flush()
	const ids = context.images.keys()
	assert.equal(ids.length, 3)
	assert.equal(context.images[ids[0]].name, 'Фото A')
	assert.equal(context.images[ids[0]].path, readers[0].result)
	assert.equal(context.images[ids[1]].path, '/card/real.jpg')
	assert.equal(context.images[ids[2]].path, readers[1].result)
	drop(image)
	drop({...image, path:'/card/later.jpg'})
	readers[2].onload()
	await flush()
	assert.equal(context.images[context.images.keys()[0]].path, '/card/later.jpg')
	stop.call(context)
	drop(image)
	assert.equal(readers.length, 3)
})
