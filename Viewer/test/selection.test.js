// Each case uses a new synthetic archive and an isolated CLI home.
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createRequire } = require('node:module')
const { spawnSync } = require('node:child_process')

const viewer = path.resolve(__dirname, '..')
const local = createRequire(path.join(viewer, 'package.json'))
const sharp = local('sharp')
const load = local('./cfg/requirejs')(local, viewer.replaceAll('\\', '/')).requirejs
load.define('version', [], () => ({ version: local('./package.json').version }))
const { Data } = load('imagegrid/data')
const { Images } = load('imagegrid/images')
const { ImageGridFeatures } = load('features/core')
for (const name of ['base', 'sort', 'history', 'location', 'recover', 'tags', 'collections', 'marks', 'filesystem']) {
    load('features/' + name)
}
function grid() {
    const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'journal', 'changes', 'tags', 'sort', 'collections', '-ui'])
    ig.logger = { push() { return this }, emit() {} }
    ig.data = Data.fromArray([])
    ig.images = Images.fromArray([])
    ig.updateJournalableActions()
    return ig
}
async function fixture(t) {
    const root = (await fs.mkdtemp(path.join(os.tmpdir(), 'imagegrid-review-'))).replaceAll('\\', '/')
    t.after(() => fs.rm(root, { force: true, recursive: true, maxRetries: 3 }))
    function cli(...args) {
        const res = spawnSync(process.execPath, [path.join(viewer, 'ig.js'), '--no-progress', ...args], {
            cwd: root, env: { ...process.env, HOME: root, USERPROFILE: root }, encoding: 'utf8', timeout: 30000,
        })
        assert.ifError(res.error)
        assert.equal(res.status, 0, res.stderr + res.stdout)
    }
    return { root, cli, src: root + '/shoot', out: root + '/proofs' }
}
async function jpeg(filename, background) {
    await fs.mkdir(path.dirname(filename), { recursive: true })
    await sharp({ create: { width: 3600, height: 100, channels: 3, background } }).jpeg().toFile(filename)
}

async function three(t) {
    const {src} = await fixture(t)
    for(const n of ['01', '02', '03']) await jpeg(src + '/' + n + '.jpg', 'red')
    const ig = grid()
    await ig.loadImages(src)
    assert.equal(ig.data.order.length, 3)
    return {ig,src}
}

test('V1 A cropped-out photo must not transfer its tags to an unrelated frame on another card', async t => {
    const { root, src } = await fixture(t)
    const second = root + '/cards/B'
    for (const [dir, color] of [[src, 'red'], [second, 'blue']]) {
        await jpeg(dir + '/one.jpg', color)
        await jpeg(dir + '/two.jpg', color)
    }
    const a = grid()
    await a.loadImages(src)
    const [hidden, shown] = a.data.order
    a.tag(['marked', 'bookmark', 'private'], hidden)
    a.crop([shown])
    await a.exportIndex({ path: root + '/cards/A' })
    assert.ok(a.data.getTags(hidden).includes('private'))
    const saved = grid()
    await saved.loadIndex(root + '/cards/A')
    assert.deepEqual(saved.data.getTags(hidden), [])

    // Simulate an older export which leaked the hidden ID to a tag file.
    const dir = root + '/cards/A/.ImageGrid'
    const filename = path.join(dir, (await fs.readdir(dir)).find(name => name.endsWith('-tags.json')))
    const old = JSON.parse(await fs.readFile(filename))
    old.tags.private = [hidden]
    await fs.writeFile(filename, JSON.stringify(old))
    const b = grid()
    await b.loadImages(second)
    assert.ok(b.data.order.includes(hidden))
    assert.deepEqual(b.data.getTags(hidden), [])
    await b.saveIndex()
    const merged = grid()
    await merged.loadIndex(root + '/cards')
    assert.equal(merged.data.order.length, 3)
    const blue = merged.data.order.find(gid =>
        merged.images[gid].base_path === second && merged.images[gid].name === a.images[hidden].name)
    assert.ok(blue)
    assert.deepEqual(merged.data.getTags(blue), [])
})

test('V2 A preview rescan must not take another single-card index from a nested directory', async t => {
    const { src, cli, out } = await fixture(t)
    await jpeg(src + '/one.jpg', 'red')
    cli('init=' + src)
    await jpeg(src + '/other/one.jpg', 'blue')
    cli('init=' + src + '/other')
    const ig = grid()
    await ig.loadIndex(src)
    const id = ig.current
    assert.deepEqual(ig.location.loaded, [src])
    await ig.getAllPreviews()
    await ig.exportImages([id], { path: out, 'export-mode': 'copy best match', 'preview-size': 1000 })
    const names = await fs.readdir(out)
    assert.equal(names.length, 1)
    const rgb = [...(await sharp(out + '/' + names[0]).raw().toBuffer()).subarray(0, 3)]
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    assert.deepEqual([rgb[0] > 240 && rgb[2] < 15, fresh.images[id].path], [true, './one.jpg'], 'RGB ' + rgb)
})

test('V8 Synchronization followed by a new named sort must keep earlier named sorts', async t => {
    const {ig,src} = await three(t)
    ig.saveOrder('Print')
    await ig.saveIndex()
    await jpeg(src + '/new.jpg', 'blue')
    await ig.loadIndex(src)
    const original = [...ig.data.sort_order.Print]
    await ig.syncIndexWithDir()
    assert.equal(ig.data.order.length,4)
    ig.saveOrder('Web')
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    assert.equal(fresh.data.sort_order.Web.length,4)
    assert.deepEqual(fresh.data.sort_order.Print,original)
})

test('V9 A new photograph must not inherit a removed photograph’s bookmark and private tag', async t => {
    const {ig,src} = await three(t)
    const id = ig.current
    const name = path.resolve(src,ig.images[id].path)
    ig.tag(['bookmark','private'],id)
    await ig.saveIndex()
    await fs.rename(name,name+'.bak')
    await ig.loadIndex(src)
    await ig.syncIndexWithDir()
    assert.equal(ig.data.order.length,2)
    assert.equal(ig.images[id],undefined)
    await ig.saveIndex()
    await jpeg(name,'blue')
    const scan = grid()
    await scan.loadIndex(src)
    await scan.syncIndexWithDir()
    await scan.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    const newId = fresh.data.order.find(key=>path.resolve(src,fresh.images[key].path)===name)
    assert.ok(newId)
    assert.deepEqual(fresh.data.getTags(newId),[])
})
