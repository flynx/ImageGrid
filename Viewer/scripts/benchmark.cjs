#!/usr/bin/env node
// Run with two Viewer directories, each with its locked dependencies installed.
// Each measurement starts a fresh Node process. No file I/O or GUI is timed.
const {execFileSync} = require('node:child_process')

function run(){
	const n = Number(process.env.N)
	const p = performance.now.bind(performance)
	let t = p()
	const load = require('./cfg/requirejs')(require,process.cwd()).requirejs
	load.define('version',[],() => ({version:require('./package.json').version}))
	const {Data} = load('imagegrid/data')
	const {Images} = load('imagegrid/images')
	const {merge} = load('features/base')
	const {ImageGridFeatures} = load('features/core')
	const ig = ImageGridFeatures.setup(['base','edit','cache','journal','crop'])
	const cold = p()-t
	function encode(offset,count){
		const order = Array.from({length:count},(_,i) => 'id'+(offset+i).toString().padStart(6,'0'))
		const ribbon_order = ['top','mid','base']
		const ribbons = Object.fromEntries(ribbon_order.map((name,i) => [name,order.filter((_,idx) => idx%3===i)]))
		return JSON.stringify({data:{
			version:'3.1', base:'base', current:order[2], order, ribbon_order, ribbons,
			tags:{tags:{picked:order.filter((_,id) => id%10===0)}}
		},images:Object.fromEntries(order.map(id => [id,{id,path:id+'.jpg',name:id,orientation:0}]))})
	}
	function decode(json){
		const obj = JSON.parse(json)
		return {data:Data.fromJSON(obj.data),images:Images.fromJSON(obj.images)}
	}
	const source = encode(0,n)
	global.gc()
	t = p()
	Object.assign(ig,decode(source))
	const read = p()-t
	global.gc()
	const heap = process.memoryUsage().heapUsed/1024/1024
	t = p()
	for(let i = 0;i<500;i++){ig.nextImage();ig.prevImage()}
	const nav = p()-t
	if(ig.current!=='id000002')throw Error('navigation failed')
	t = p()
	for(let i = 0;i<10;i++){
		if(ig.data.tags.values('picked').length!==n/10)throw Error('tag count')
	}
	const query = (p()-t)/10
	t = p()
	for(let i = 0;i<3;i++){ig.firstGlobalImage();ig.lastGlobalImage()}
	const jump = (p()-t)/6
	const a = decode(encode(0,n/2)), b = decode(encode(n/2,n/2))
	global.gc()
	t = p()
	merge(a,b)
	const join = p()-t
	if(a.data.getImages().length!==n || a.images.keys().length!==n || a.data.tags.values('picked').length!==n/10) throw Error('merged state')
	console.log(JSON.stringify({n,cold,read,nav,query,jump,join,heap}))
}

const roots = process.argv.slice(2)
if(roots.length != 2){
	console.error('Usage: node scripts/benchmark.cjs baseline/Viewer candidate/Viewer')
	process.exit(2)
}
console.log('Node', process.version, process.platform, process.arch)
console.log('Each cell is median / maximum across three fresh processes.')
console.log('Cold setup, JSON decode, 1000 navigation actions, one of 10 lookups,')
console.log('one of 6 endpoint jumps and merge are in ms. Used heap after GC is in MiB.')
console.log('n build cold read nav query jump join heap')
for(const n of [1000, 10000, 100000]){
	const results = [[], []]
	for(let i = 0; i < 3; i++){
		roots.forEach((cwd, index) => {
			const row = execFileSync(process.execPath, ['--expose-gc', '-'], {
				cwd, input: '(' + run.toString() + ')()', encoding: 'utf8',
				env: {...process.env, N: n},
			})
			results[index].push(JSON.parse(row))
		})
	}
	for(const [index, rows] of results.entries()){
		const cells = ['cold', 'read', 'nav', 'query', 'jump', 'join', 'heap'].map(key => {
			const values = rows.map(row => row[key]).sort((a,b) => a-b)
			return values.slice(1).map(v => v.toFixed(3)).join('/')
		})
		console.log(n, index ? 'after' : 'before', ...cells)
	}
}
