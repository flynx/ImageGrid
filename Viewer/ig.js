#!/usr/bin/env node
/**********************************************************************
* 
* ImageGrid.CLI entry point...
*
*
**********************************************************************/

// A worker launched with ELECTRON_RUN_AS_NODE includes the entry script.
// ig-argv expects the packaged form without it when running inside app.asar.
if(process.versions.electron && require.main === module &&
		require('node:path').basename(__dirname) === 'app.asar'){
	process.argv.splice(1,1)
	global.ELECTRON_PACKAGED = true }

var first = global.ELECTRON_PACKAGED ? 1 : 2
if(process.argv[first] === 'archive'){
	// Archive paths and options belong to the drive tools. Keep their parser
	// independent of the Viewer action loader, including on a card-only copy.
	var desktop = process.versions.electron && process.type === 'browser'
	function done(status){
		process.exitCode = status
		if(desktop){ require('electron').app.exit(status) } }
	require('./archive.js')(process.argv.slice(first+1)).then(
		() => done(0),
		err => {
			console.error('Archive:', err.message || err)
			done(1) })
	return }


//var DEBUG = DEBUG != null ? DEBUG : true

// Global scope pollution test...
if(process.env.IMAGEGRID_DEBUG){
	global.__global = global.__global || {...global}
	global.scopeDiff = function(cur=global, base=__global){
		return Object.keys(cur)
			.filter(function(k){ return base[k] !== cur[k] }) 
			.reduce(function(res, k){
				res[k] = cur[k]
				return res }, {})} }



/*********************************************************************/

require('node:module').enableCompileCache?.()
// NOTE: importing this before require fixes several issues with lib/util 
// 		conflicting with stuff...
require('repl')

var path = require('path')

// setup module loaders...
require = require('./cfg/requirejs')(require, path.resolve(__dirname)).requirejs
require.main = {filename: (nodeRequire.main || {}).filename}

// The CLI can run after npm ci, without a generated browser version.js.
require.define('version', [], function(){
	return {version: nodeRequire('./package.json').version} })

var core = require('features/core')
// XXX for some reason if this is not loaded here things break in CLI...
// 		...setting priority does not help...
var cli = require('features/cli')
var meta = require('features/meta')



/*********************************************************************/

// XXX SETUP
//require('features/all')

// NOTE: this is here to simplify importing...
var ImageGridFeatures =
module.ImageGridFeatures = 
	core.ImageGridFeatures

// setup actions and start...
ImageGridFeatures
	.setup([
		// XXX SETUP should this do a full setup...
		//'imagegrid-testing',
		'imagegrid-commandline',
	])
	.start()




/**********************************************************************
* vim:set ts=4 sw=4 :                                                */
