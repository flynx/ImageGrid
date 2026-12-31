const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const {spawnSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// Drive the main process with deterministic timers and no native windows.
function desktop(){
	const windows = []
	const screen = Object.assign(new EventEmitter(),{
		displays: [{workArea:{x:0,y:0,width:1280,height:800}}],
		getAllDisplays(){ return this.displays },
		getPrimaryDisplay(){ return this.displays[0] },
	})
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
		getBounds(){ return this.bounds }
		setBounds(bounds){ this.bounds = {...bounds} }
		isFullScreen(){ return !!this.full }
		isMinimized(){ return !!this.minimized }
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
			if(name === 'electron'){ return {ipcMain, app, BrowserWindow, screen} }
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
	return {windows, splash, viewer, send, timers, screen}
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

test('unplugging a monitor recovers offscreen windows and respects fullscreen and minimize', () => {
	const {viewer,screen,send} = desktop()
	const secondary = {workArea:{x:-1920,y:0,width:1920,height:1080}}
	const bounds = {x:-1900,y:50,width:1600,height:900}
	screen.displays.push(secondary)
	viewer.bounds = bounds
	send('show')
	assert.equal(viewer.bounds,bounds)
	screen.displays.pop()
	screen.emit('display-removed',{},secondary)
	assert.deepEqual(viewer.bounds,{x:0,y:0,width:1280,height:800})
	viewer.minimized = true
	viewer.bounds = bounds
	screen.emit('display-metrics-changed')
	assert.equal(viewer.bounds,bounds)
	viewer.minimized = false
	viewer.emit('restore')
	assert.equal(viewer.bounds.x,0)
	viewer.full = true
	viewer.bounds = bounds
	screen.emit('display-removed')
	assert.equal(viewer.bounds,bounds)
	viewer.full = false
	viewer.emit('leave-full-screen')
	assert.equal(viewer.bounds.x,0)
})

test('desktop architecture restrictions do not block make help or CLI targets', t => {
	const make = target => spawnSync('make', ['-n', 'ARCH=armv7l', target], {
		cwd: path.resolve(__dirname, '..'), encoding: 'utf8',
	})
	const help = make('help')
	if(help.error?.code === 'ENOENT'){ return t.skip('make is not installed') }
	assert.equal(help.status, 0, help.stderr)
	const cli = make('devel-cli')
	assert.equal(cli.status, 0, cli.stderr)
	const dist = make('dist')
	assert.notEqual(dist.status, 0)
	assert.match(dist.stderr, /Electron 45 desktop builds require a 64-bit target/)
})

test('help links keep their destinations without inline scripts', () => {
	const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
	load.define('version', [], () => ({version:'test'}))
	const widgets = load('features/ui-widgets')
	for(const [html,kind,target] of [
		[widgets.action2lnk('showDoc'), 'action', 'showDoc'],
		[widgets.feature2lnk('ui-introspection'), 'feature', 'ui-introspection'],
		[widgets.doc2html(' .shiftImageUp()'), 'action', 'shiftImageUp'],
	]){
		assert.doesNotMatch(html, /onclick=/i)
		assert.match(html, new RegExp('data-help="'+ kind +'"'))
		assert.equal(JSON.parse(decodeURIComponent(html.match(/data-target="([^"]+)"/)[1])), target)
	}
})
