#!/usr/bin/env node
// Run from Viewer/ with Info-ZIP available: node scripts/check-dist.js dist/*.zip
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const packages = require('../package-lock.json').packages
const version = packages['node_modules/electron'].version

// Check the cached upstream binary against the Electron package pinned by npm ci.
async function checkElectron(archive){
	const {createHash} = require('node:crypto')
	const {createReadStream} = require('node:fs')
	const name = path.basename(archive)
	const digest = require('../node_modules/electron/checksums.json')[name]
	assert.ok(digest && name.startsWith('electron-v' + version + '-'),
		'Unknown Electron archive for v' + version + ': ' + name)
	const hash = createHash('sha256')
	for await (const chunk of createReadStream(archive)){
		hash.update(chunk) }
	assert.equal(hash.digest('hex'), digest, 'Checksum mismatch for ' + archive)
	console.log('Verified', name)
}

function checkDistribution(archive){
	const target = path.basename(archive).match(/-(darwin|win32|linux)-([a-z0-9]+)\.zip$/)
	assert.ok(target, 'Missing OS or architecture in ' + archive)
	const [, os, arch] = target
	const unzip = (...args) => execFileSync('unzip', args,
		{encoding: 'utf8', maxBuffer: 8 * 1024 * 1024})
	unzip('-tqq', archive)
	const entries = new Set(unzip('-Z1', archive).split(/\r?\n/))
	const requireEntry = name => assert.ok(entries.has(name), 'Missing ' + name)
	for(const name of ['INFO', 'LICENSE', 'LICENSE.electron', 'LICENSES.chromium.html']){
		requireEntry(name) }
	const info = unzip('-p', archive, 'INFO').split(/\r?\n/)
	assert.ok(info.includes('electron: v' + version), 'Unexpected Electron version in INFO')

	let resources = 'resources/'
	if(os == 'darwin'){
		const app = info[0] + '.app/Contents/'
		requireEntry(app + 'Info.plist')
		requireEntry(app + 'MacOS/' + info[0])
		requireEntry(app + 'Frameworks/Electron Framework.framework/Versions/Current')
		resources = app + 'Resources/'
	} else {
		requireEntry((process.env.APP_BIN || 'ig') + (os == 'win32' ? '.exe' : '')) }

	requireEntry(resources + 'app.asar')
	assert.ok(!entries.has(resources + 'default_app.asar'), 'Unexpected default Electron app')
	const modules = resources + 'app.asar.unpacked/node_modules/'
	requireEntry(modules + 'sharp/package.json')
	const platform = os + '-' + arch
	const sharp = 'sharp-' + platform
	const nativeVersion = packages['node_modules/@img/' + sharp].version
	requireEntry(modules + '@img/' + sharp + '/lib/' + sharp + '-' + nativeVersion + '.node')
	const lib = modules + '@img/sharp-' + (os == 'win32' ? '' : 'libvips-') + platform
	assert.ok([...entries].some(name => name.startsWith(lib + '/lib/libvips')
		&& /\.(?:so(?:\.\d+)*|dylib|dll)$/i.test(name)), 'Missing libvips for ' + platform)
	console.log('Verified', archive)
}

const archives = process.argv.slice(2)
if(archives[0] == '--electron'){
	assert.equal(archives.length, 2)
	checkElectron(archives[1]).catch(err => {
		console.error(err.message)
		process.exitCode = 1 })
} else {
	assert.ok(archives.length, 'Pass at least one ZIP file')
	archives.forEach(checkDistribution) }
