const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const {EventEmitter} = require('node:events')
const load = require('../cfg/requirejs')(require,path.resolve(__dirname,'..')).requirejs
load.define('version',[],()=>({version:'test'}))
const {ExternalEditor} = load('features/external-editor')
const open = ExternalEditor.actions.openInExtenalEditor.func

test('external editors receive one literal filename per placeholder and no shell', async t => {
	const editor = {path:'My Editor', arguments:'--mode "full screen" "$PATH" --file=$TARGET'}
	const image = {base_path:path.resolve('Series A'),path:'Кадр "(4)" $&.jpg'}
	const ctx = {
		config:{'external-editors':[editor]}, images:{a:image}, data:{getImage:()=> 'a'},
	}
	const child = Object.assign(new EventEmitter(),{unref:t.mock.fn()})
	const spawn = t.mock.method(load('child_process'),'spawn',()=>{
		queueMicrotask(()=>child.emit('spawn'))
		return child })
	await open.call(ctx)
	const file = path.resolve(image.base_path,image.path)
	assert.deepEqual(spawn.mock.calls[0].arguments,
		[editor.path,['--mode','full screen',file,'--file='+file],{shell:false,stdio:'ignore',detached:true}])
	editor.arguments = ''
	await open.call(ctx)
	assert.deepEqual(spawn.mock.calls[1].arguments[1],[file])
	editor.arguments = '"unfinished'
	assert.throws(()=>open.call(ctx),/Unclosed/)
	assert.equal(spawn.mock.callCount(),2)
})
