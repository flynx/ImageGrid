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
		constructor(){
			super()
			windows.push(this)
			this.webContents = Object.assign(new EventEmitter(), {
				mainFrame: {},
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
	function send(name, source=sender, frame=source.mainFrame){
		ipcMain.emit(name, {sender:source, senderFrame:frame})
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
