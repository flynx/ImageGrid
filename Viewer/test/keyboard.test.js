const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const load = require('../cfg/requirejs')(require, path.resolve(__dirname, '..')).requirejs
load.define('version', [], () => ({version: require('../package.json').version}))
const {Keyboard, GLOBAL_KEYBOARD} = load('features/keyboard')
const start = Keyboard.handlers.find(([event]) => event == 'start')[1]

function viewer(){
	const context = Object.create(Keyboard.actions)
	context.toggleKeyboardHandling = () => {}
	start.call(context)
	return context
}

test('editing one window leaves default and other window bindings intact', () => {
	const defaults = structuredClone(GLOBAL_KEYBOARD)
	const first = viewer()
	const second = viewer()
	first.keybindings.Viewer.Left = 'nextImage'
	first.keybindings.Slideshow.drop.push('X')
	assert.deepEqual(GLOBAL_KEYBOARD, defaults)
	assert.deepEqual(second.keybindings, defaults)
})

test('reset restores independent nested bindings, even after a second edit', () => {
	const context = viewer()
	const defaults = structuredClone(GLOBAL_KEYBOARD)
	for(let i = 0; i < 2; i++){
		const previous = context.keybindings
		previous.Viewer.Right = 'prevImage'
		previous.Slideshow.drop.pop()
		start.call(context)
		assert.equal(context.keybindings, previous)
		context.resetKeyBindings()
		assert.deepEqual(context.keybindings, defaults)
		assert.notEqual(context.keybindings.Slideshow.drop, previous.Slideshow.drop)
	}
})

test('switching keyboard targets detaches the old handler and stopping detaches the new one', t => {
	function target(){
		const callbacks = []
		return {
			keydown(fn){ callbacks.push(fn) },
			off(event, fn){
				assert.equal(event, 'keydown')
				const i = callbacks.indexOf(fn)
				if(i >= 0) callbacks.splice(i, 1)
			},
			press(){ callbacks.forEach(fn => fn()) },
		}
	}
	const first = target()
	const second = target()
	const ctx = Object.create(Keyboard.actions)
	ctx.config = {'keyboard-event-source': 'viewer', 'keyboard-max-key-repeat-rate': -1}
	ctx.keyPress = t.mock.fn()
	ctx.dom = first
	ctx.toggleKeyboardHandling('on')
	first.press()
	ctx.dom = second
	ctx.toggleKeyboardHandling('on')
	first.press()
	second.press()
	ctx.toggleKeyboardHandling('off')
	second.press()
	assert.equal(ctx.keyPress.mock.callCount(), 2)
})

const {Slideshow} = load('features/ui-slideshow')
const toggle = Slideshow.handlers.find(([name]) => name == 'toggleSlideshow')[1]

function slideshow(){
	const win = new EventTarget()
	const listeners = []
	const dom = {
		0: {ownerDocument: {defaultView: win}},
		on(name, fn){
			listeners.push({name, fn})
			return this
		},
		off(name, fn){
			for(let i = listeners.length - 1; i >= 0; i--){
				if(listeners[i].name == name && listeners[i].fn == fn) listeners.splice(i, 1)
			}
			return this
		},
	}
	const ctx = {
		dom, config: {}, running: true, timer: 'running',
		toggleSlideshow(){ return this.running ? 'on' : 'off' },
		toggleSlideshowTimer(state){
			if(state == '?') return this.timer
			this.timer = state
		},
	}
	toggle.call(ctx)
	return {ctx, win, listeners}
}

test('restarting the slideshow timer never duplicates the click handler', () => {
	const {ctx, listeners} = slideshow()
	toggle.call(ctx)
	toggle.call(ctx)
	assert.equal(listeners.filter(e => e.name == 'click').length, 1)
	ctx.running = false
	toggle.call(ctx)
	assert.equal(listeners.length, 0)
})

test('window focus resumes an automatic pause only and respects manual pauses', () => {
	const {ctx, win} = slideshow()
	win.dispatchEvent(new Event('blur'))
	win.dispatchEvent(new Event('blur'))
	assert.equal(ctx.timer, 'paused')
	win.dispatchEvent(new Event('focus'))
	assert.equal(ctx.timer, 'running')
	ctx.timer = 'paused'
	win.dispatchEvent(new Event('blur'))
	win.dispatchEvent(new Event('focus'))
	assert.equal(ctx.timer, 'paused')
	ctx.timer = 'running'
	ctx.config['slideshow-pause-on-blur'] = false
	toggle.call(ctx)
	win.dispatchEvent(new Event('blur'))
	assert.equal(ctx.timer, 'running')
})

test('a stopped slideshow never resumes from a late focus event', () => {
	const {ctx, win} = slideshow()
	win.dispatchEvent(new Event('blur'))
	ctx.running = false
	ctx.timer = 'off'
	toggle.call(ctx)
	win.dispatchEvent(new Event('focus'))
	assert.equal(ctx.timer, 'off')
})

test('macOS Command shortcuts follow the Viewer actions and survive reset', () => {
	const context = viewer()
	context.resetKeyBindings()
	const keys = context.keybindings.Viewer
	for(const key of ['S', 'Z', 'shift_Z', 'C']){
		assert.ok(keys['ctrl_' + key])
		assert.equal(keys['meta_' + key], process.platform === 'darwin' ? keys['ctrl_' + key] : undefined)
	}
	assert.equal(context.keybindings['Single Image'].meta_C,
		process.platform === 'darwin' ? 'NEXT' : undefined)
	assert.equal(keys.S, 'slideshowDialog')
})

test('native window deactivation pauses once even if Chromium also reports blur', () => {
	const {ctx,win} = slideshow()
	win.dispatchEvent(new Event('viewer-blur'))
	assert.equal(ctx.timer,'paused')
	win.dispatchEvent(new Event('blur'))
	win.dispatchEvent(new Event('viewer-focus'))
	assert.equal(ctx.timer,'running')
	ctx.timer = 'paused'
	win.dispatchEvent(new Event('viewer-blur'))
	win.dispatchEvent(new Event('viewer-focus'))
	assert.equal(ctx.timer,'paused')
})

test('non-Latin shortcuts use physical keys without remapping a Latin layout', () => {
	const {event2key} = load('lib/keyboard')
	for(const key of ['ы','س','σ']){
		assert.deepEqual(event2key({originalEvent:{key,code:'KeyS',keyCode:0,ctrlKey:true}}),['ctrl','S'])
	}
	assert.deepEqual(event2key({key:'z',code:'KeyW',keyCode:0,metaKey:true}),['meta','Z'])
	assert.deepEqual(event2key({key:'Я',code:'KeyZ',keyCode:1071,metaKey:true,shiftKey:true}),
		['meta','shift','Z'])
})

test('repeating arrows do not eat a modifier change or a different physical key', () => {
	const {dropRepeatingkeys} = load('lib/keyboard')
	const seen = []
	const handle = dropRepeatingkeys(e=>seen.push([e.code,!!e.shiftKey]),20)
	handle({code:'ArrowRight',keyCode:0,shiftKey:true})
	handle({code:'ArrowRight',keyCode:0,shiftKey:true})
	handle({code:'ArrowRight',keyCode:0,shiftKey:false})
	handle({code:'ArrowLeft',keyCode:0,shiftKey:false})
	assert.deepEqual(seen,[['ArrowRight',true],['ArrowRight',false],['ArrowLeft',false]])
})

test('starting playback with an inactive native window pauses until real activation', () => {
	const {ctx,win} = slideshow()
	ctx.__stopSlideshowEvents()
	ctx.dom[0].ownerDocument.appWindowFocused = false
	toggle.call(ctx)
	assert.equal(ctx.timer, 'paused')
	win.dispatchEvent(new Event('focus'))
	assert.equal(ctx.timer, 'paused')
	ctx.dom[0].ownerDocument.appWindowFocused = true
	win.dispatchEvent(new Event('viewer-focus'))
	assert.equal(ctx.timer, 'running')
})

test('the pause-on-blur menu stores off as a string', () => {
	const {ctx,win} = slideshow()
	ctx.config['slideshow-pause-on-blur'] = 'off'
	win.dispatchEvent(new Event('viewer-blur'))
	assert.equal(ctx.timer, 'running')
})
