#!/usr/bin/env node
/**********************************************************************
* 
* ImageGrid.Viewer Electron entry point...
*
*
* NOTE: this is kept as simple as possible to speed up initial loading.
*
**********************************************************************/

// Global scope pollution test...
if(process.env.IMAGEGRID_DEBUG){
	global.__global = {...global}
	global.scopeDiff = function(cur=global, base=__global){
		return Object.keys(cur)
			.filter(function(k){ return base[k] !== cur[k] })
			.reduce(function(res, k){
				res[k] = cur[k]
				return res }, {})} }


/*********************************************************************/


var electron = require('electron')
var path = require('path')
var url = require('url')

var VERSION = require('./version').version



//---------------------------------------------------------------------

var app = electron.app
var BrowserWindow = electron.BrowserWindow
var ipcMain = electron.ipcMain

// 
global.ELECTRON_PACKAGED = app.isPackaged

// used to let e.js know that the CLI wants to start the GUI..
global.START_GUI = false




/*********************************************************************/
// XXX do we need multiwindow support???


// Splash window...
//
// XXX might be nice to show load progress on splash...
var SPLASH
var SPLASH_TIMEOUT = 20 * 1000
function createSplash(force=false){
	// singleton window...
	if(!force && SPLASH){
		return SPLASH }

	// NOTE: this is done here as this does not depend on code loading, 
	// 		thus showing the splash significantly faster...
	SPLASH = new BrowserWindow({
		// let the window to get ready before we show it to the user...
		show: false,

		transparent: true,
		frame: false,
		center: true,
		width: 840, 
		height: 540,

		alwaysOnTop: true,

		resizable: false,
		movable: false,
		minimizable: false,
		maximizable: false,
		fullscreenable: false,

		autoHideMenuBar: true,
	})
	SPLASH.loadURL(url.format({
		pathname: path.join(__dirname, 'splash.html'),
		protocol: 'file:',
		slashes: true
	}))
	// Closing and reopening the splash can race both the preference read
	// and the timeout. Each callback belongs to this window only.
	var splash = SPLASH
	splash.once('ready-to-show', async function(){
		try {
			var disabled = await splash.webContents.executeJavaScript('localStorage.disableSplashScreen')
			if(splash !== SPLASH || splash.isDestroyed()){
				return }
			if(disabled){
				return splash.destroy() }
			await splash.webContents.executeJavaScript(
				`document.getElementById("version").innerText = ${JSON.stringify(VERSION)}`)
			if(splash === SPLASH && !splash.isDestroyed()){
				splash.show() }
		} catch(err){
			if(!splash.isDestroyed()){
				console.error(err)
				splash.destroy() } } })
	splash.on('closed', function(){
		if(splash === SPLASH){
			SPLASH = null
			WIN && WIN.webContents.send('viewer-state', {appSplashScreen: false}) } })

	WIN && WIN.webContents.send('viewer-state', {appSplashScreen: true})
	if(SPLASH_TIMEOUT){
		setTimeout(function(){
			if(!splash.isDestroyed()){
				splash.destroy() } }, SPLASH_TIMEOUT) }

	return splash }


// Create main window...
//
// NOTE: initial window metrics are loaded by the app feature...
// 		XXX should this be done here???
//
// XXX handle maximize corretly...
// 		...currently it does not differ visually from fullscreen -- either
// 		make them the same or keep them separate visually...
var WIN
function createWindow(force=false){
	// singleton window...
	if(!force && WIN){
		return WIN }

	// Create the browser window.
	WIN = new BrowserWindow({
		webPreferences: {
			nodeIntegration: false,
			nodeIntegrationInWorker: false,
			contextIsolation: true,
			// The isolated preload owns the existing native image pipeline.
			sandbox: false,
			preload: path.join(__dirname, 'preload.js'),
		},

		// let the window get ready before we show it to the user...
		show: false,
		frame: false,

		backgroundColor: '#333333',

		width: 800, 
		height: 600,

		fullscreenable: true,

		// XXX not sure about this...
		//maximizable: false,

		//autoHideMenuBar: true,
	})
	// disable default menu...
	WIN.setMenu(null)
	WIN.webContents.setWindowOpenHandler(() => ({action:'deny'}))
	WIN.webContents.on('will-navigate', event => event.preventDefault())
	WIN.webContents.on('will-attach-webview', event => event.preventDefault())
	WIN.loadURL(url.pathToFileURL(path.join(__dirname, 'desktop.html')).href)

	WIN.webContents.on('did-finish-load', function(){
		WIN.webContents.send('viewer-focus', WIN.isFocused())
		WIN.webContents.send('viewer-state', {
			readyToShow: true,
			appDevTools: WIN.webContents.isDevToolsOpened(),
			appSplashScreen: !!SPLASH,
		}) })
	// On macOS a request can complete asynchronously. Window manager
	// shortcuts can also change the state without sending a renderer IPC.
	WIN.on('enter-full-screen', function(){
		WIN.webContents.send('full-screen-changed', true) })
	// The OS can deactivate a window while Chromium retains DOM focus.
	WIN.on('blur', () => WIN && WIN.webContents.send('viewer-focus', false))
	WIN.on('focus', () => WIN && WIN.webContents.send('viewer-focus', true))
	WIN.on('restore', recoverWindow)
	WIN.on('leave-full-screen', function(){
		recoverWindow()
		WIN.webContents.send('full-screen-changed', false) })
	WIN.on('closed', 
		function(){ WIN = null })

	// devtools...
	WIN.webContents.on('devtools-opened', 
		function(){
			WIN && WIN.webContents.send('viewer-state', {appDevTools: true}) })
	WIN.webContents.on('devtools-closed', 
		function(){
			WIN && WIN.webContents.send('viewer-state', {appDevTools: false}) })

	// handle env...
	// devtools for different windows...
	process.env.IMAGEGRID_DEBUG
		&& WIN.webContents.openDevTools({mode: 'undocked'})
	// Force show window...
	process.env.IMAGEGRID_FORCE_SHOW
		&& WIN.show()

	return WIN }



// - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - 

// Start the app...
//
function start(){
	var _start = function(){
		electron.screen.on('display-removed', recoverWindow)
		electron.screen.on('display-metrics-changed', recoverWindow)
		createSplash()
		createWindow() }
	// NOTE: by this time (arg parsing and stuff) the app may already 
	//		be ready...
	app.isReady() ?
		_start()
		: app.on('ready', _start) }



//---------------------------------------------------------------------
// Event handlers...

// A close event must be accepted or cancelled before beforeunload returns.
// The renderer cannot supply dialog text, a file path or a command.
function fromViewer(event){
	return WIN && event.sender === WIN.webContents
		&& event.senderFrame === WIN.webContents.mainFrame }

ipcMain.on('confirmDiscard', function(event){
	event.returnValue = !!fromViewer(event) && electron.dialog.showMessageBoxSync(WIN, {
		type: 'warning',
		message: 'Close ImageGrid and discard unsaved changes?',
		detail: 'To keep your edits, continue editing and save the index first.',
		buttons: ['Continue editing', 'Discard changes'],
		defaultId: 0,
		cancelId: 0,
		noLink: true,
	}) === 1 })

// Review receives a frozen selection of local filenames. The child has no
// channel back to the edit session and never receives an index or commands.
var review
ipcMain.on('client-review', function(event, items, start){
	if(!fromViewer(event) || !Array.isArray(items) || !items.length ||
			!Number.isInteger(start) || start < 0 || start >= items.length){
		return }
	if(review && !review.isDestroyed()){
		return review.focus() }
	const photos = []
	for(const item of items){
		if(!item || typeof item.file !== 'string' || !path.isAbsolute(item.file) ||
				typeof item.name !== 'string' || ![0,90,180,270].includes(item.angle)){
			return }
		photos.push({
			url: url.pathToFileURL(item.file).href,
			name: path.basename(item.name),
			angle: item.angle, x:item.horizontal ? -1 : 1, y:item.vertical ? -1 : 1,
		}) }
	const child = review = new BrowserWindow({
		parent: WIN, modal:true, show:false, width:1040, height:760,
		minWidth:480, minHeight:360, backgroundColor:'#191919',
		webPreferences: {
			sandbox:true, contextIsolation:true, nodeIntegration:false,
			preload:path.join(__dirname,'review.js'),
		},
	})
	child.setMenu(null)
	child.webContents.setWindowOpenHandler(() => ({action:'deny'}))
	child.webContents.on('will-navigate', event => event.preventDefault())
	child.once('closed', () => { if(review === child){ review = null } })
	child.webContents.once('did-finish-load', () => {
		child.webContents.send('review-photos',photos,start)
		child.show() })
	child.loadURL(url.pathToFileURL(path.join(__dirname,'review.html')).href)
})

// Window states...
function recoverWindow(){
	if(!WIN || WIN.isDestroyed() || WIN.isMinimized() || WIN.isFullScreen()){ return }
	// Keep valid positions on secondary displays, including negative x.
	// Recover a window whose saved monitor has been unplugged.
	var bounds = WIN.getBounds()
	var visible = electron.screen.getAllDisplays().some(function({workArea: area}){
		return Math.min(bounds.x + bounds.width, area.x + area.width)
				- Math.max(bounds.x, area.x) >= 64
			&& Math.min(bounds.y + bounds.height, area.y + area.height)
				- Math.max(bounds.y, area.y) >= 64 })
	if(!visible){
		var area = electron.screen.getPrimaryDisplay().workArea
		var width = Math.min(bounds.width, area.width)
		var height = Math.min(bounds.height, area.height)
		WIN.setBounds({width, height,
			x: area.x + Math.floor((area.width - width)/2),
			y: area.y + Math.floor((area.height - height)/2)}) }
}

ipcMain.on('show', function(event){
	if(!fromViewer(event)){
		return }
	recoverWindow()
	WIN.show() })
ipcMain.on('hide', function(event){
	fromViewer(event) && WIN.hide() })
ipcMain.on('minimize', function(event){
	fromViewer(event) && WIN.minimize() })

ipcMain.on('enterFullScreen', function(event){
	fromViewer(event) && WIN.setFullScreen(true) })
ipcMain.on('exitFullScreen', function(event){
	fromViewer(event) && WIN.setFullScreen(false) })

// Splash screen...
ipcMain.on('openSplashScreen', function(event){
	fromViewer(event) && createSplash() })
ipcMain.on('closeSplashScreen', function(event){
	if(!fromViewer(event) || !SPLASH){
		return }
	var splash = SPLASH
	setTimeout(function(){
		if(!splash.isDestroyed()){
			splash.destroy() } }, 10) })

// DevTools...
ipcMain.on('openDevTools', function(event){
	fromViewer(event) && WIN.webContents.openDevTools({mode: 'undocked', activate: true}) })
ipcMain.on('closeDevTools', function(event){
	fromViewer(event) && WIN.webContents.closeDevTools() })



//---------------------------------------------------------------------
// Event handlers (macOS)...

// On macOS it's common to re-create a window in the app when the
// dock icon is clicked and there are no other windows open.
// XXX test...
app.on('activate', function(){
	WIN || createWindow() }) 

// Quit when all windows are closed.
// On macOS it is common for applications and their menu bar
// to stay active until the user quits explicitly with Cmd + Q
app.on('window-all-closed', function(){
	process.platform !== 'darwin'
		&& app.quit() })



//---------------------------------------------------------------------
// start things up...

// Chromium flags and Finder launch tokens are not ImageGrid commands.
// Preserve the executable (and the entry script in development) for ig.js.
var offset = ELECTRON_PACKAGED ? 1 : 2
var args = process.argv.slice(1)
	.filter(function(arg){
		return !/^(?:--(?:inspect(?:-brk)?|remote-debugging-port|user-data-dir|no-sandbox|disable-gpu|enable-logging)(?:=|$)|-psn_)/.test(arg) })
process.argv.splice(1, process.argv.length, ...args)

process.argv.length > offset ?
	// got some arguments -- delegate to ig.js...
	(require('./ig') 
		&& global.START_GUI 
		&& start())
	// start the viewer...
	: start()




/**********************************************************************
* vim:set ts=4 sw=4 :                                                */
