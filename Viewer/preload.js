// Trusted desktop code only. No Node objects, viewer actions, or IPC
// primitives are bridged into the page's main world.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const {ipcRenderer} = require('electron')

ipcRenderer.on('viewer-focus', (_, focused) => {
	// The slideshow can be started after the window already lost focus.
	document.appWindowFocused = focused
	window.dispatchEvent(new Event(focused ? 'viewer-focus' : 'viewer-blur'))
})

ipcRenderer.on('viewer-state', (_, state) => {
	for(const key of ['readyToShow','appSplashScreen','appDevTools']){
		if(typeof state[key] === 'boolean'){ document[key] = state[key] } }
})

window.addEventListener('DOMContentLoaded', () => {
	// These browser libraries share globals. Load only bundled resources
	// from a fixed list in the isolated world, never a path from the DOM.
	for(const name of [
			'ext-lib/jquery.js', 'ext-lib/jquery-ui.js',
			'ext-lib/jquery.ui.touch-punch.min.js', 'ext-lib/velocity.min.js',
			'ext-lib/hammer.min.js', 'ext-lib/jquery.hammer.js', 'lib/jli.js']){
		const filename = path.join(__dirname,name)
		vm.runInThisContext(fs.readFileSync(filename,'utf8'),{filename}) }
	require('./cfg/requirejs')(require,__dirname.replace(/\\/g,'/')).requirejs('ui')
}, {once:true})
