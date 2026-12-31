const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// Drive the main process with deterministic timers and no native windows.
function desktop(){
	const windows = []
	const timers = []
	const ipcMain = new EventEmitter()
	const app = Object.assign(new EventEmitter(), {isReady: () => true, isPackaged: true})
	class BrowserWindow extends EventEmitter {
		constructor(options){
			super()
			this.options = options
			windows.push(this)
			this.webContents = Object.assign(new EventEmitter(), {
				mainFrame: {},
				setWindowOpenHandler: fn => { this.open = fn },
				send: () => {},
				executeJavaScript: async () => {},
				openDevTools: () => { this.tools = true },
				closeDevTools: () => { this.tools = false },
			})
		}
		setMenu(){}
		loadURL(){}
		show(){ this.visible = true }
		isDestroyed(){ return !!this.closed }
		destroy(){
			assert.ok(!this.closed)
			this.closed = true
			this.emit('closed')
		}
	}
	const main = path.resolve(__dirname, '../e.js')
	const context = {
		__dirname: path.dirname(main),
		process: {env:{}, argv:['ig']},
		setTimeout(fn, ms){ timers.push({fn, ms}) },
		require(name){
			if(name === 'electron'){ return {ipcMain, app, BrowserWindow} }
			if(name === './version'){ return {version:'test'} }
			return require(name)
		},
	}
	context.global = context
	vm.runInNewContext(fs.readFileSync(main, 'utf8'), context)
	const [splash, viewer] = windows
	const sender = viewer.webContents
	function send(name, source=sender, frame=source.mainFrame,...args){
		ipcMain.emit(name, {sender:source, senderFrame:frame},...args)
	}
	return {windows, splash, viewer, send, timers}
}

test('only the viewer main frame can control the splash and developer tools', () => {
	const {windows, splash, viewer, send, timers} = desktop()
	for(const args of [[splash.webContents], [viewer.webContents, {}]]){
		send('closeSplashScreen', ...args)
		send('openDevTools', ...args)
		assert.equal(timers.some(t => t.ms === 10), false)
		assert.ok(!viewer.tools)
	}
	splash.destroy()
	send('openSplashScreen', viewer.webContents, {})
	assert.equal(windows.length, 2)
	send('openDevTools')
	assert.equal(viewer.tools, true)
	send('closeDevTools', viewer.webContents, {})
	assert.equal(viewer.tools, true)
	send('closeDevTools')
	assert.equal(viewer.tools, false)
})

test('old splash callbacks cannot show or close a replacement window', async () => {
	const {windows, splash, send, timers} = desktop()
	splash.emit('ready-to-show')
	send('closeSplashScreen')
	const oldTimers = timers.slice()
	splash.destroy()
	send('openSplashScreen')
	const replacement = windows[2]
	await new Promise(resolve => setImmediate(resolve))
	assert.ok(!replacement.visible)
	for(const {fn} of oldTimers){ fn() }
	assert.ok(!replacement.closed)
	send('closeSplashScreen')
	timers.at(-1).fn()
	assert.ok(replacement.closed)
})

test('desktop content cannot start a second window or navigate the privileged preload', () => {
	const {viewer} = desktop()
	const prefs = viewer.options.webPreferences
	assert.equal(prefs.nodeIntegration, false)
	assert.equal(prefs.nodeIntegrationInWorker, false)
	assert.equal(prefs.contextIsolation, true)
	assert.equal(viewer.open().action, 'deny')
	for(const event of ['will-navigate','will-attach-webview']){
		let blocked = false
		viewer.webContents.emit(event, {preventDefault(){ blocked = true }})
		assert.ok(blocked) }
})

test('only the viewer can open a sandboxed client review for local photos', () => {
	const {windows, splash, viewer, send} = desktop()
	const items = [{name:'frame.jpg',file:path.resolve('frame.jpg'),angle:0}]
	const main = viewer.webContents
	send('client-review',splash.webContents,undefined,items,0)
	send('client-review',main,{},items,0)
	send('client-review',main,undefined,[{...items[0],file:'relative'}],0)
	assert.equal(windows.length,2)
	send('client-review',main,undefined,items,0)
	assert.equal(windows.length,3)
	assert.equal(windows[2].options.webPreferences.sandbox,true)
	assert.equal(windows[2].options.webPreferences.nodeIntegration,false)
	send('openDevTools',windows[2].webContents)
	assert.ok(!viewer.tools)
})
