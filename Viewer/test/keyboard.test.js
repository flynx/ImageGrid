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
