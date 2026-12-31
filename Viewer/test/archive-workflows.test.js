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

test('02 | A preview rescan after merging cards must not export blue B when red A is selected', async t => {
    const root = await temp(t)
    const cards = root + '/cards'
    let id
    for (const [name, width, color] of [['A', 400, 'red'], ['B', 1600, 'blue']]) {
        const card = grid()
        const dir = cards + '/' + name
        await jpeg(dir + '/one.jpg', width, color)
        await card.loadImages(dir)
        id ??= card.current
        assert.equal(card.current, id)
        if (name === 'B') {
            const rel = '.ImageGrid/1080px/' + id + ' - one.jpg'
            await jpeg(dir + '/' + rel, 1080, color)
            card.images[id].preview = { '1080px': rel }
        }
        await card.saveIndex()
    }
    const merged = grid()
    await merged.loadIndex(cards)
    assert.equal(merged.data.order.length, 2)
    assert.equal(merged.images[id].base_path, cards + '/A')
    await merged.exportIndex({ path: root + '/merged' })
    const fresh = grid()
    await fresh.loadIndex(root + '/merged')
    await fresh.getAllPreviews()
    const out = root + '/selection'
    await fresh.exportImages([id], { path: out, 'export-mode': 'copy best match', 'preview-size': 1000 })
    const files = await fs.readdir(out)
    assert.equal(files.length, 1)
    const rgb = [...(await sharp(out + '/' + files[0]).raw().toBuffer()).subarray(0, 3)]
    assert.ok(rgb[0] > 240 && rgb[2] < 15, 'Expected red, got RGB ' + rgb)
})

test('03 | Clean export must reject the source under another spelling on a case-insensitive volume', async t => {
    const { ig, dir, root } = await shoot(t, 1)
    const alias = root + '/shoot'
    const alternate = await fs.stat(alias).catch(e => { if (e.code !== 'ENOENT') throw e })
    if (!alternate || alternate.ino !== (await fs.stat(dir)).ino) return t.skip('Case-sensitive directory')
    await ig.saveIndex()
    const original = await fs.readFile(dir + '/one.jpg')
    ig.makeResizedImage = resize
    await assert.rejects(ig.exportImages({ path: alias, 'clean-target': true, 'export-mode': 'resize', 'preview-size': 200 }))
    await fs.access(dir + '/.ImageGrid')
    assert.deepEqual(await fs.readFile(dir + '/one.jpg'), original)
})

test('04 | Saving dropped files to the default ./ must leave unrelated working files in place', async t => {
    const { root, dir } = await shoot(t, 1)
    const cwd = root + '/unrelated'
    await fs.mkdir(cwd)
    await fs.writeFile(cwd + '/notes', 'keep')
    const ig = grid()
    ig.loadURLs([dir + '/one.jpg'])
    assert.ok(!ig.location.path)
    // Only the isolated test process enters this disposable directory.
    const previous = process.cwd()
    try {
        process.chdir(cwd)
        assert.equal(await fs.realpath('.'), await fs.realpath(cwd))
        await ig.exportIndex({ ...ig.config['export-settings'], path: './' }).catch(err => t.diagnostic(err.message))
    } finally { process.chdir(previous) }
    assert.deepEqual(await fs.readdir(cwd), ['notes'])
    assert.equal(await fs.readFile(cwd + '/notes', 'utf8'), 'keep')
})

test('09 | Moving an unprocessed frame during resize must not silently shorten the export', async t => {
    const { ig, root } = await shoot(t, 2)
    const out = root + '/resized'
    const second = ig.data.order[1]
    let moved = false
    ig.makeResizedImage = async function (...args) {
        const result = await resize.apply(this, args)
        if (!moved) {
            moved = true
            ig.shiftImageUp(second)
        }
        return result
    }
    try {
        await ig.exportImages({ path: out, 'export-mode': 'resize', 'preview-size': 200, 'clean-target': true })
    } catch (err) {
        assert.match(err.message, /changed|modified|cancel|retry/i)
        await assert.rejects(fs.access(out), {code: 'ENOENT'})
        return
    }
    assert.ok(moved)
    const photos = (await fs.readdir(out, { recursive: true })).filter(f => f.endsWith('.jpg'))
    assert.equal(photos.length, 2, 'Succeeded with the following files: ' + photos.join(', '))
})

test('10 | An 800px index export must not carry a 1600px original via a hard-linked preview', async t => {
    const { ig, root, dir } = await shoot(t, 1)
    await fs.link(dir + '/one.jpg', dir + '/alias.jpg')
    ig.images[ig.current].preview = { '640px': 'alias.jpg' }
    ig.makeResizedImage = resize
    const out = root + '/shared'
    await ig.exportIndex({ path: out, 'export-mode': 'resize', 'preview-size-limit': 800 })
    const photos = (await fs.readdir(out, { recursive: true })).filter(f => f.endsWith('.jpg'))
    assert.ok(photos.length)
    for (const photo of photos) {
        const { width } = await sharp(out + '/' + photo).metadata()
        assert.ok(width <= 800, photo + ' is ' + width + 'px')
    }
})

test('a size limit also excludes a mislabeled independent copy of the original', async t => {
    const { ig, root, dir } = await shoot(t, 1)
    await fs.copyFile(dir + '/one.jpg', dir + '/stale.jpg')
    ig.images[ig.current].preview = { '320px': 'stale.jpg' }
    ig.makeResizedImage = resize
    const out = root + '/resized'
    await ig.exportIndex({ path: out, 'export-mode': 'resize', 'preview-size-limit': 800 })
    await assert.rejects(fs.access(out + '/stale.jpg'), { code: 'ENOENT' })
    assert.equal((await sharp(out + '/one.jpg').metadata()).width, 800)
    await assert.rejects(ig.exportIndex({ path: root + '/best', 'export-mode': 'copy best match' }, 800),
        /No matching preview/)
})

test('absolute destinations cannot move the working directory or one of its parents', async t => {
    const { root, dir } = await shoot(t, 1)
    const ig = grid()
    ig.loadURLs([dir + '/one.jpg'])
    const parent = root + '/other'
    const cwd = parent + '/project'
    await fs.mkdir(cwd, {recursive: true})
    const previous = process.cwd()
    try {
        process.chdir(cwd)
        for (const dest of [cwd, parent]) {
            await assert.rejects(ig.exportImages({path: dest, 'clean-target': true}), /working directory/)
        }
    } finally { process.chdir(previous) }
    assert.deepEqual(await fs.readdir(cwd), [])
})

async function histories(t) {
    const { ig, dir } = await shoot(t, 2)
    const [a, b] = ig.data.order
    const first = '20250101000000'
    const index = dir + '/.ImageGrid'
    await file.writeIndex({
        data: ig.data.json(), images: ig.images.json(),
        collections: { x: { title: 'Best', count: 1 } },
        'collections/x/data': Data.fromArray([a]).json(),
    }, index, first)
    await file.writeIndex({ data: ig.data.json(), 'collections/x/data': Data.fromArray([b]).json() }, index, '20250102000000')
    return { dir, first, a, b }
}

test('06 | Full save of a historical revision must restore even an unopened collection', async t => {
    const { dir, first, a } = await histories(t)
    const ig = grid()
    await ig.loadIndex(dir, first)
    ig.markChanged('all')
    ig.location.historic = true
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(dir)
    await fresh.loadCollection('Best', true)
    assert.deepEqual(fresh.data.order, [a])
})

test('07 | A failed load must leave previously unopened collections accessible after recovery', async t => {
    const { dir, b } = await histories(t)
    const ig = grid()
    await ig.loadIndex(dir)
    ig.data.tag('pending', ig.current)
    ig.markChanged('tags')
    await assert.rejects(ig.loadOrRecover({ data: { version: '3.1', ribbons: {} } }))
    assert.ok(ig.changes)
    await ig.loadCollection('Best', true)
    assert.deepEqual(ig.data.order, [b])
})

test('08 | A second Save during initial publication must not permanently block later saves', { timeout: 10000 }, async t => {
    const { ig, dir } = await shoot(t, 1)
    const fse = local('fs-extra')
    const move = fse.move
    const id = ig.current
    let second
    t.mock.method(fse, 'move', async function (src, dest, ...rest) {
        const result = await move.call(fse, src, dest, ...rest)
        if (!second && dest.endsWith('.json')) {
            ig.data.tag('later', id)
            ig.markChanged('tags')
            second = ig.saveIndex()
        }
        return result
    })
    await ig.saveIndex()
    assert.ok(second, 'Initial publication hook was not reached')
    await second
    assert.ok((await file.loadIndex(dir))[dir].tags.tags.later.includes(id))
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(dir)
    assert.ok(fresh.data.getTags(id).includes('later'))
})

test('historic save refuses to substitute a newer collection when the chosen data is missing', async t => {
    const {dir, first} = await histories(t)
    const ig = grid()
    await ig.loadIndex(dir, first)
    ig.markChanged('all')
    ig.location.historic = true
    const base = dir + '/.ImageGrid'
    await fs.rename(base + '/collections/x/' + first + '-data.json', base + '/old.copy')
    const before = await fs.readdir(base)
    await assert.rejects(ig.saveIndex(), /Missing collection data/)
    assert.deepEqual(await fs.readdir(base), before)
    assert.ok(ig.changes)
    assert.equal(ig.location.from, first)
})

test('05 | Starting sync on A and switching to B must not remove unavailable records from B', { timeout: 10000 }, async t => {
    const { ig, dir, root } = await shoot(t, 1)
    await ig.saveIndex()
    const other = grid()
    const b = root + '/B'
    await jpeg(b + '/live.jpg')
    await jpeg(b + '/offline.jpg')
    await other.loadImages(b)
    await other.saveIndex()
    await fs.rename(b + '/offline.jpg', b + '/offline.bak')
    await jpeg(dir + '/new-on-A.jpg')
    const wait = Promise.withResolvers()
    const entered = Promise.withResolvers()
    const glob = fs.glob
    t.mock.method(fs, 'glob', async function* (pattern, options) {
        if (options?.cwd === dir) {
            entered.resolve()
            await wait.promise
        }
        yield* glob(pattern, options)
    })
    const task = assert.rejects(ig.syncIndexWithDir(), /changed during synchronization/)
    await entered.promise
    try { await ig.loadIndex(b) } finally { wait.resolve() }
    await task
    assert.deepEqual(ig.data.order, other.data.order)
    assert.equal(ig.changes, false)
})

test('11 | A new collection on a fresh import must prompt before closing', async t => {
    const { ig } = await shoot(t)
    // Inject only the Cancel answer, without launching a GUI or touching the native clipboard.
    const handler = load('features/app').ElectronHost.actions.confirmClose.func
    const confirmClose = require('node:vm').runInNewContext('(' + handler.toString() + ')', {
        electron: { ipcRenderer: { sendSync: () => false } }
    })
    assert.equal(confirmClose.call(ig), true)
    ig.saveCollection('New picks', 'current')
    assert.ok(ig.collections['New picks'])
    assert.equal(confirmClose.call(ig), false, 'Close allowed without asking to discard the new collection')
})

test('a named order on a fresh import needs confirmation even with an empty journal', async t => {
    const { ig } = await shoot(t)
    const handler = load('features/app').ElectronHost.actions.confirmClose.func
    const confirmClose = require('node:vm').runInNewContext('(' + handler.toString() + ')', {
        electron: { ipcRenderer: { sendSync: () => false } }
    })
    ig.saveOrder('Print')
    ig.clearJournal()
    assert.equal(confirmClose.call(ig), false)
    await ig.saveIndex()
    assert.equal(confirmClose.call(ig), true)
})

const processArchive = path.resolve(viewer, '../Archive/media/img/my/work/process-archive.cjs')

test('12 | Direct processing must refuse a shoot with an unfinished card before calling ig init', { skip: process.platform === 'win32' }, async t => {
    const root = await temp(t)
    const dir = root + '/shoot'
    await jpeg(dir + '/20250101.001/preview (RAW)/one.jpg')
    const pending = dir + '/.ig-pending-abc123'
    await fs.mkdir(pending + '/card', { recursive: true })
    await fs.writeFile(pending + '/transfer.json', JSON.stringify({ name: '20250101.002', multi: 'yes', title: 'Test' }))
    const bin = root + '/bin'
    await fs.mkdir(bin)
    await fs.writeFile(bin + '/ig', '#!/bin/sh\necho "$@" > "$PWD/index-command"\n', { mode: 0o755 })
    const result = spawnSync(process.execPath, [processArchive, '-c', dir], {
        cwd: root, encoding: 'utf8', timeout: 10000, env: { ...process.env, PATH: bin }
    })
    assert.ifError(result.error)
    const command = await fs.readFile(root + '/index-command', 'utf8').catch(err => {
        if (err.code !== 'ENOENT') throw err
    })
    assert.equal(command, undefined, 'Called ig ' + command)
    assert.notEqual(result.status, 0)
})

test('13 | Low-resolution processing must keep a distinct preview when a legacy filename is taken',
    { skip: process.platform === 'win32' }, async t => {
        if (spawnSync('exiftool', ['-ver']).error?.code === 'ENOENT') return t.skip('Requires ExifTool')
        const root = await temp(t)
        const dir = root + '/shoot'
        const source = dir + '/card/frame.tiff'
        const blue = root + '/blue.jpg'
        const previews = dir + '/preview (RAW)'
        await jpeg(previews + '/frame.jpg', 320, 'red')
        await jpeg(blue, 400, 'blue')
        await fs.mkdir(path.dirname(source), { recursive: true })
        await sharp(blue).tiff().toFile(source)
        const embedded = spawnSync('exiftool', ['-overwrite_original', '-PreviewImage<=' + blue, source],
            { encoding: 'utf8', timeout: 10000 })
        assert.equal(embedded.status, 0, embedded.stderr)
        // The input is below 900px. Stand in for a no-upscale vips call with a byte copy.
        const bin = root + '/bin'
        await fs.mkdir(bin)
        await fs.writeFile(bin + '/vips', '#!/bin/sh\nexec cp "$2" "$(printf %s "$3" | cut -d "[" -f 1)"\n', { mode: 0o755 })
        const result = spawnSync(process.execPath, [processArchive, '-l', '-c', '--skip-cache', dir], {
            // First launch of the temporary vips script can take >15 s on macOS.
            cwd: root, encoding: 'utf8', timeout: process.platform === 'darwin' ? 60000 : 15000,
            env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH }
        })
        assert.ifError(result.error)
        assert.equal(result.status, 0, result.stderr)
        const names = (await fs.readdir(previews)).filter(name => /\.jpg$/i.test(name))
        const colors = []
        for (const name of names) {
            const rgb = await sharp(previews + '/' + name).raw().toBuffer()
            colors.push(rgb[0] > 240 ? 'red' : rgb[2] > 240 ? 'blue' : 'other')
        }
        assert.deepEqual(colors.sort(), ['blue', 'red'])
    })
