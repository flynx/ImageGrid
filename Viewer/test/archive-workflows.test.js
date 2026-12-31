// End-to-end archive review cases. Each test uses disposable files.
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
load.define('version', [], () => ({version: local('./package.json').version}))
const { Data } = load('imagegrid/data')
const { Images } = load('imagegrid/images')
const file = load('imagegrid/file')
const { ImageGridFeatures } = load('features/core')
for (const name of ['base', 'sort', 'history', 'location', 'recover', 'tags', 'collections', 'marks', 'filesystem']) {
    load('features/' + name)
}
const resize = load('features/sharp').Sharp.actions.makeResizedImage.func
function grid() {
    const ig = ImageGridFeatures.setup(['fs-writer', 'cache', 'journal', 'changes', 'tags', 'sort', 'collections', '-ui'])
    ig.logger = { push() { return this }, emit() {} }
    ig.data = Data.fromArray([])
    ig.images = Images.fromArray([])
    ig.updateJournalableActions()
    return ig
}
async function temp(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'imagegrid-review-'))
    t.after(() => fs.rm(dir, { force: true, recursive: true, maxRetries: 3 }))
    return dir.replaceAll('\\', '/')
}
async function jpeg(filename, width = 1600, background = 'red') {
    await fs.mkdir(path.dirname(filename), { recursive: true })
    await sharp({ create: { width, height: 100, channels: 3, background } }).jpeg().toFile(filename)
}
async function shoot(t, count = 3) {
    const root = await temp(t)
    const dir = root + '/Shoot'
    for (const name of ['one', 'two', 'three'].slice(0, count)) await jpeg(dir + '/' + name + '.jpg')
    const ig = grid()
    await ig.loadImages(dir)
    assert.equal(ig.data.order.length, count)
    return { ig, root, dir }
}

test('01 | A first manual move after a full save must survive an ordinary save and reopen', async t => {
    const { ig, dir } = await shoot(t)
    await ig.saveIndex()
    await ig.loadIndex(dir)
    const before = [...ig.data.order]
    ig.focusImage(before[1])
    ig.shiftImageRight()
    const expected = [before[0], before[2], before[1]]
    assert.deepEqual(ig.data.order, expected)
    await ig.saveIndex()
    assert.equal(ig.changes, false)
    const fresh = grid()
    await fresh.loadIndex(dir)
    assert.deepEqual(fresh.data.order, expected)
})

test('read legacy initial sort deltas and save the first new order and cache as complete maps', async t => {
    const { ig, dir } = await shoot(t)
    await ig.saveIndex()
    const base = dir + '/.ImageGrid'
    const order = ig.data.order.slice()
    const stamp = file.saveTimestamp()
    await file.writeIndex({'sort_order-diff': { Old: order }, 'sort_cache-diff': { Old: order }}, base, stamp)
    await ig.loadIndex(dir)
    ig.saveOrder('Print')
    ig.data.sort_method = 'Web'
    ig.cacheOrder()
    const { date } = await ig.saveIndex()
    for (const [section, title] of [['sort_order','Print'], ['sort_cache','Web']]) {
        const map = JSON.parse(await fs.readFile(base + '/' + date + '-' + section + '.json', 'utf8'))
        assert.deepEqual(map.Old, order)
        assert.deepEqual(map[title], order)
    }
    const result = spawnSync(process.execPath, [path.join(viewer, 'ig.js'), '--no-progress', 'info=' + dir], {
        cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir }
    })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /Image count: 3/)
})
