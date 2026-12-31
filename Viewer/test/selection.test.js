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

test('V5 Undo after uncrop must not invert the full ribbon stack', async t => {
    const {ig,src} = await three(t)
    const [a,b,c] = ig.data.order
    ig.shiftImageUp(a)
    ig.focusImage(b)
    await ig.saveIndex()
    await ig.loadIndex(src)
    ig.focusImage(b)
    const layout = g => g.data.ribbon_order.map(r => g.data.getImages(r).map(id => g.images[id].path))
    const original = layout(ig)
    assert.deepEqual(original.map(r=>r.length), [1,2])
    ig.cropRibbon()
    ig.shiftImageRight()
    assert.deepEqual(ig.data.getImages(), [c,b])
    ig.uncrop()
    assert.deepEqual(layout(ig),original)
    ig.undo()
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    assert.deepEqual(layout(fresh), original)
})

test('V6 An ordinary save must persist a named order in a reopened collection', async t => {
    const {ig,src} = await three(t)
    ig.saveCollection('Series', 'current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    await ig.loadCollection('Series',true)
    assert.equal(ig.collection,'Series')
    ig.saveOrder('Print')
    const expected = [...ig.data.sort_order.Print]
    assert.ok(ig.changes)
    await ig.saveIndex()
    assert.equal(ig.changes,false)
    const fresh = grid()
    await fresh.loadIndex(src)
    await fresh.loadCollection('Series',true)
    assert.deepEqual(fresh.data.sort_order?.Print,expected)
})

test('V7 A full history restore must not pick up a later collection or order', async t => {
    const {ig,src} = await three(t)
    const {date} = await ig.saveIndex()
    ig.saveOrder('Print')
    ig.saveCollection('Customer','current')
    await ig.saveIndex()
    const view = grid()
    const names = g => [Object.keys(g.collections || {}), Object.keys(g.data.sort_order || {})]
    await view.loadIndex(src)
    assert.deepEqual(names(view),[['Customer'],['Print']])
    await view.loadIndex(src,date)
    assert.deepEqual(names(view),[[],[]])
    // File > Edit history and Save (full).
    view.markChanged('all')
    view.location.historic = true
    await view.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    assert.deepEqual(names(fresh), [[],[]])
})

test('V10 Manual order in a collection survives switching to Name, saving and reopening', async t => {
    const {ig,src} = await three(t)
    const names = (g,ids=g.data.order) => ids.map(x=>g.images[x].name)
    const first = ig.current
    ig.shiftImageRight()
    ig.saveCollection('Series','current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    await ig.loadCollection('Series',true)
    ig.focusImage(first)
    ig.shiftImageRight()
    const manual = names(ig)
    assert.deepEqual(manual,['02','03','01'])
    ig.toggleImageSort(null,'Name',false)
    assert.deepEqual(names(ig,ig.data.sort_order.Manual),manual)
    await ig.saveIndex()
    assert.equal(ig.changes,false)
    const fresh = grid()
    await fresh.loadIndex(src)
    await fresh.loadCollection('Series',true)
    fresh.loadOrder('Manual')
    assert.deepEqual(names(fresh),manual)
})

test('after uncrop, redo cannot apply an undone crop move to the parent', async t => {
    const {ig} = await three(t)
    const [a,b] = ig.data.order
    ig.shiftImageUp(a)
    ig.focusImage(b)
    const original = [...ig.data.order]
    ig.cropRibbon()
    ig.shiftImageRight()
    ig.undo()
    ig.uncrop()
    ig.redo()
    assert.deepEqual(ig.data.order,original)
})

test('switching out before saving keeps named orders local to their collections', async t => {
    const {ig,src} = await three(t)
    ig.saveOrder('Root')
    ig.saveCollection('Series','current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    await ig.loadCollection('Series',true)
    ig.saveOrder('Series only')
    await ig.loadCollection('$ALL',true)
    await ig.saveIndex()
    const fresh = grid()
    await fresh.loadIndex(src)
    assert.equal(fresh.data.sort_order['Series only'],undefined)
    assert.ok(fresh.data.sort_order.Root)
    await fresh.loadCollection('Series',true)
    assert.deepEqual(fresh.data.sort_order['Series only'],fresh.data.order)
})

test('V3 An exact 1080px preview generated by init should be used by copy best match', async t => {
    const { src, cli, out } = await fixture(t)
    await jpeg(src + '/one.jpg', 'red')
    cli('init=' + src)
    const previews = src + '/.ImageGrid/1080px'
    const [name] = await fs.readdir(previews)
    assert.equal((await sharp(previews + '/' + name).metadata()).width, 1080)
    cli('export', 'from=' + src, 'to=' + out, '--mode=copy best match', '--image-size=1080')
    assert.equal((await sharp(out + '/one.jpg').metadata()).width, 1080)
})

test('V4 A read-only repair should leave a valid archive without cached metadata unchanged', async t => {
    const { src, cli } = await fixture(t)
    await jpeg(src + '/one.jpg', 'red')
    const ig = grid()
    await ig.loadImages(src)
    await ig.saveIndex()
    const snapshot = async () => (await fs.readdir(src, { recursive: true })).sort()
    const before = await snapshot()
    cli('repair=' + src, '--ro')
    assert.deepEqual(await snapshot(), before)
})

test('restore early collection with absent sort after later manual sort and save twice', async t=>{
    const {ig,src}=await three(t)
    ig.saveCollection('Series','current')
    const {date}=await ig.saveIndex()
    await ig.loadIndex(src)
    await ig.loadCollection('Series',true)
    ig.saveOrder('Print')
    ig.shiftImageRight()
    await ig.saveIndex()
    const old = grid()
    await old.loadIndex(src,date)
    old.location.historic=true
    old.markChanged('all')
    await old.saveIndex()
    for(let n=0;n<2;n++){
        const fresh=grid()
        await fresh.loadIndex(src)
        await fresh.loadCollection('Series',true)
        assert.deepEqual(Object.keys(fresh.data.sort_order||{}),[])
        assert.deepEqual(fresh.data.order.map(x=>fresh.images[x].name),['01','02','03'])
        fresh.markChanged('all')
        await fresh.saveIndex()
    }
})
test('new photo after removal has no private tag, bookmark or place in Print',async t=>{
    const {ig,src}=await three(t)
    const id=ig.current
    const name=path.resolve(src,ig.images[id].path)
    ig.tag(['bookmark','marked','private'],id)
    ig.saveOrder('Print')
    await ig.saveIndex()
    await fs.rename(name,name+'.bak')
    await ig.loadIndex(src)
    await ig.syncIndexWithDir()
    await ig.saveIndex()
    await jpeg(name,'blue')
    await ig.loadIndex(src)
    await ig.syncIndexWithDir()
    await ig.saveIndex()
    await ig.loadIndex(src)
    assert.deepEqual(ig.data.getTags(id),[])
    assert.ok(!ig.data.sort_order.Print.includes(id))
})
test('nested crop undo and redo keep the parent ribbon and base unchanged',async t=>{
    const {ig,src}=await three(t)
    const [a,b]=ig.data.order
    ig.shiftImageUp(a)
    ig.focusImage(b)
    await ig.saveIndex()
    await ig.loadIndex(src)
    const before=ig.data.json()
    ig.cropRibbon()
    ig.cropRibbon()
    ig.shiftImageRight()
    ig.uncrop('all')
    ig.undo()
    ig.redo()
    assert.deepEqual(ig.data.ribbon_order,before.ribbon_order)
    assert.deepEqual(ig.data.order,before.order)
    assert.equal(ig.data.base,before.base)
})
test('save pending root and collection sorts without overwriting one with the other',async t=>{
    const {ig,src}=await three(t)
    ig.saveCollection('A','current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    ig.saveOrder('Root')
    await ig.loadCollection('A',true)
    ig.shiftImageRight()
    ig.saveOrder('Local')
    await ig.saveIndex()
    const fresh=grid()
    await fresh.loadIndex(src)
    assert.deepEqual(Object.keys(fresh.data.sort_order),['Root'])
    await fresh.loadCollection('A',true)
    assert.deepEqual(fresh.data.sort_order.Local,ig.data.order)
    assert.equal(fresh.data.sort_order.Root,undefined)
})
test('after moving between three collections each saves its own Print order',async t=>{
    const {ig,src}=await three(t)
    const titles=['one','two','three']
    for(const title of titles)ig.saveCollection(title,'current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    const expected={}
    for(const [i,title] of titles.entries()){
        await ig.loadCollection(title,true)
        ig.focusImage(ig.data.order[0])
        for(let n=0;n<i;n++)ig.shiftImageRight()
        ig.saveOrder('Print')
        expected[title]=[...ig.data.order]
    }
    await ig.saveIndex()
    const fresh=grid()
    await fresh.loadIndex(src)
    for(const title of titles){
        await fresh.loadCollection(title,true)
        assert.deepEqual(fresh.data.sort_order.Print,expected[title],title)
    }
})

test('undo and redo of the crop itself still work before a manual exit',async t=>{
    const {ig} = await three(t)
    const [a,b] = ig.data.order
    ig.shiftImageUp(a)
    ig.focusImage(b)
    ig.cropRibbon()
    const visible = ig.data.getImages()
    ig.undo()
    assert.equal(ig.data.ribbon_order.length,2)
    ig.redo()
    assert.ok(ig.cropped)
    assert.deepEqual(ig.data.getImages(),visible)
})

test('a same-name replacement must not inherit a removed photo’s cached pixels',async t=>{
    const {src,cli,out}=await fixture(t)
    await jpeg(src+'/stay.jpg','green')
    await jpeg(src+'/reuse.jpg','red')
    cli('init='+src)
    const ig=grid()
    await ig.loadIndex(src)
    await fs.rename(src+'/reuse.jpg',src+'/reuse.jpg.old')
    await ig.syncIndexWithDir()
    await ig.saveIndex()
    await jpeg(src+'/reuse.jpg','blue')
    cli('init='+src)
    await ig.loadIndex(src)
    cli('export','from='+src,'to='+out,'--mode=copy best match','--image-size=1080')
    const rgb=await sharp(out+'/reuse.jpg').raw().toBuffer()
    assert.ok(rgb[2]>240 && rgb[0]<10, 'Exported RGB '+[...rgb.subarray(0,3)])
})
test('unrelated photo with a reused name must not reappear in an old client collection',async t=>{
    const {ig,src}=await three(t)
    const id=ig.current
    const name=path.resolve(src,ig.images[id].path)
    ig.saveCollection('Client','current')
    await ig.saveIndex()
    await fs.rename(name,name+'.bak')
    await ig.loadIndex(src)
    await ig.syncIndexWithDir()
    await ig.saveIndex()
    await jpeg(name,'blue')
    await ig.loadIndex(src)
    await ig.syncIndexWithDir()
    await ig.saveIndex()
    const fresh=grid()
    await fresh.loadIndex(src)
    const newid=fresh.data.order.find(x=>path.resolve(src,fresh.images[x].path)===name)
    await fresh.loadCollection('Client',true)
    assert.ok(newid && !fresh.data.order.includes(newid))
    assert.equal(fresh.data.order.length,2)
    assert.ok(fresh.data.order.every(x=>fresh.images[x]))
})

test('collection marks and sorts survive removal of another frame',async t=>{
    const {ig,src}=await three(t)
    const [a,b,c]=ig.data.order
    ig.saveCollection('Client','current')
    await ig.saveIndex()
    await ig.loadIndex(src)
    await ig.loadCollection('Client',true)
    ig.tag(['marked','bookmark'],b)
    ig.saveOrder('Print')
    await ig.saveIndex()
    const check=async ()=>{
        const view=grid()
        await view.loadIndex(src)
        await view.loadCollection('Client',true)
        assert.ok(view.data.getTags(b).includes('marked'))
        assert.ok(view.data.getTags(b).includes('bookmark'))
        return view
    }
    await check()
    const g=grid()
    await g.loadIndex(src)
    await fs.rename(path.resolve(src,g.images[a].path),src+'/offline')
    await g.syncIndexWithDir()
    await g.saveIndex()
    const view=await check()
    assert.deepEqual(view.data.sort_order.Print,[b,c])
})
test('unreadable collection stops sync before removing photos',async t=>{
    const {ig,src}=await three(t)
    ig.saveCollection('Client','current')
    await ig.saveIndex()
    const g=grid()
    await g.loadIndex(src)
    const name=path.resolve(src,g.images[g.current].path)
    await fs.rename(name,name+'.bak')
    await fs.rename(src+'/.ImageGrid/collections',src+'/.ImageGrid/disabled')
    await assert.rejects(g.syncIndexWithDir())
    assert.equal(g.data.order.length,3)
    assert.equal(g.images.length,3)
    assert.equal(g.changes,false)
})

test('directory sync cannot write the full directory into a crop or client collection',async t=>{
    const {ig,src}=await three(t)
    const [a,b]=ig.data.order
    ig.crop([a,b])
    ig.saveCollection('Client','current')
    ig.uncrop()
    await ig.saveIndex()
    await jpeg(src+'/new.jpg','blue')
    await ig.loadIndex(src)
    ig.crop([a,b])
    await assert.rejects(ig.syncIndexWithDir(),/full archive/)
    ig.uncrop()
    await ig.loadCollection('Client',true)
    await assert.rejects(ig.syncIndexWithDir(),/full archive/)
    assert.deepEqual(ig.data.getImages(),[a,b])
    assert.equal(ig.images.length,3)
})

test('a same-size change between scans blocks stale previews and preserves the existing edit',async t=>{
    const {src,cli,out}=await fixture(t)
    const file=src+'/frame.jpg'
    await jpeg(file,'red')
    cli('init='+src)
    const ig=grid()
    await ig.loadIndex(src)
    const first=ig.current
    ig.tag('private',first)
    await ig.saveIndex()
    const old=await fs.stat(file)
    await fs.rename(file,file+'.saved')
    await jpeg(file,'blue')
    assert.equal((await fs.stat(file)).size,old.size)
    const later=new Date(old.mtimeMs+10000)
    await fs.utimes(file,later,later)
    assert.throws(()=>cli('init='+src),/Original changed since indexing/)
    assert.throws(()=>cli('export','from='+src,'to='+out,'--mode=copy best match','--image-size=1080'),
        /Original changed since indexing/)
    await assert.rejects(ig.exportIndex({path:out}),/Original changed since indexing/)
    await assert.rejects(fs.access(out),{code:'ENOENT'})
    await fs.rename(file,src+'/new.jpg')
    await fs.rename(file+'.saved',file)
    cli('init='+src)
    const fresh=grid()
    await fresh.loadIndex(src)
    assert.equal(fresh.data.order.length,2)
    assert.ok(fresh.data.getTags(first).includes('private'))
    assert.deepEqual(fresh.data.getTags(fresh.data.order.find(id=>id!==first)),[])
})

test('an exported reduced index can be opened, synchronized and exported again',async t=>{
    const {src,cli,out}=await fixture(t)
    await jpeg(src+'/frame.jpg','red')
    cli('init='+src)
    const ig=grid()
    await ig.loadIndex(src)
    await ig.exportIndex({'export-mode':'copy best match',path:out},1080)
    const fresh=grid()
    await fresh.loadIndex(out)
    await fresh.syncIndexWithDir()
    assert.equal(fresh.data.order.length,1)
    await fresh.exportIndex({path:out+'-again'})
    assert.equal((await sharp(out+'-again/frame.jpg').metadata()).width,1080)
})

test('fresh Load images and a rescan do not adopt a prior index’s preview by filename',async t=>{
    const {src,cli,out}=await fixture(t)
    await jpeg(src+'/frame.jpg','red')
    cli('init='+src)
    await fs.rename(src+'/frame.jpg',src+'/old.bak')
    await jpeg(src+'/frame.jpg','blue')
    const fresh=grid()
    await fresh.loadImages(src)
    await fresh.getAllPreviews()
    await fresh.exportImages([fresh.current],{path:out,'export-mode':'copy best match','preview-size':1080})
    const [file]=await fs.readdir(out)
    const rgb=await sharp(path.join(out,file)).raw().toBuffer()
    assert.ok(rgb[2]>240 && rgb[0]<10, 'Exported RGB '+[...rgb.subarray(0,3)])
})

for(const previews of [false, true]){
    test('client exports reject a changed original with previews = '+previews, async t=>{
        const {src, out, cli} = await fixture(t)
        const original = src+'/pick.jpg'
        await jpeg(original, 'red')
        await jpeg(src+'/other.jpg', 'green')
        const ig = grid()
        if(previews){
            cli('init='+src)
            await ig.loadIndex(src)
        } else {
            await ig.loadImages(src)
        }
        const id = ig.data.order.find(id => ig.images[id].name === 'pick')
        ig.tag('selected', id)
        ig.crop([id])
        ig.saveCollection('Client', 'current')
        ig.uncrop()
        await ig.saveIndex()
        await fs.rename(original, original+'.saved')
        await sharp({create:{width:1700,height:101,channels:3,background:'blue'}}).jpeg().toFile(original)
        await ig.loadIndex(src)
        const changed = /Original changed since indexing/
        await assert.rejects(ig.syncIndexWithDir(), changed)
        await ig.loadCollection('Client', true)
        assert.deepEqual(ig.data.getImages(), [id])
        await assert.rejects(ig.exportIndex({path:out}), changed)
        for(const mode of [['--image-size=120'], ['--mode=copy best match','--image-size=5000']]){
            assert.throws(()=>cli('export','from='+src,'collection=Client','to='+out,...mode), changed)
        }
        await assert.rejects(fs.access(out), {code:'ENOENT'})
        assert.ok(ig.data.getTags(id).includes('selected'))
    })
}

test('copy best match still exports an available preview when the original is offline', async t=>{
    const {src, out, cli} = await fixture(t)
    await jpeg(src+'/pick.jpg', 'red')
    cli('init='+src)
    await fs.rename(src+'/pick.jpg', src+'/offline')
    cli('export','from='+src,'to='+out,'--mode=copy best match','--image-size=1080')
    assert.equal((await sharp(out+'/pick.jpg').metadata()).width,1080)
})

test('case-only rename retains the selected ID on insensitive volumes and distinct files elsewhere',async t=>{
    const {src, cli} = await fixture(t)
    const lower = src+'/frame.jpg', upper = src+'/frame.JPG'
    await jpeg(lower,'red')
    const insensitive = await fs.stat(upper).catch(()=>null)
    cli('init='+src)
    const ig = grid()
    await ig.loadIndex(src)
    const id = ig.current
    ig.tag('selected', id)
    await ig.saveIndex()
    if(insensitive){
        await fs.rename(lower, upper)
    } else {
        await jpeg(upper,'blue')
    }
    cli('update='+src)
    await ig.loadIndex(src)
    assert.equal(ig.data.order.length, insensitive ? 1 : 2)
    assert.ok(ig.data.getTags(id).includes('selected'))
    assert.equal(ig.images[id].path, insensitive ? './frame.JPG' : './frame.jpg')
    if(insensitive){
        await fs.rename(upper, upper+'.saved')
        await jpeg(lower,'blue')
        const time = new Date(Date.now()+60000)
        await fs.utimes(lower,time,time)
        assert.throws(()=>cli('update='+src),/Original changed since indexing/)
    } else {
        const second = ig.data.order.find(key=>key!==id)
        assert.deepEqual(ig.data.getTags(second),[])
    }
})

for(const direction of ['above','below']){
    test('new ribbon '+direction+' keeps same-name cards and their tags separate after export',async t=>{
        const {src, root, out, cli} = await fixture(t)
        const other = root+'/card'
        await jpeg(src+'/frame.jpg','green')
        await jpeg(other+'/frame.jpg','red')
        cli('init='+other)
        await fs.rename(other+'/frame.jpg',other+'/old.bak')
        await jpeg(other+'/frame.jpg','blue')
        const ig=grid()
        await ig.loadImages(src)
        const first=ig.current
        ig.tag('selected',first)
        await ig.loadImagesAsRibbon(other,direction)
        const second=ig.data.order.find(id=>id!==first)
        assert.ok(second)
        assert.equal(ig.images.length,2)
        assert.ok(ig.changes)
        assert.equal(ig.data.getRibbonOrder(second),direction==='above'?0:1)
        await ig.getPreviews('all',other+'/.ImageGrid')
        await ig.exportIndex({path:out})
        const fresh=grid()
        await fresh.loadIndex(out)
        assert.equal(fresh.data.order.length,2)
        assert.deepEqual(fresh.data.getTags(second),[])
        assert.ok(fresh.data.getTags(first).includes('selected'))
        const rgb=async id=>sharp(path.resolve(out,fresh.images[id].path)).raw().toBuffer()
        assert.ok((await rgb(first))[1]>115)
        assert.ok((await rgb(second))[2]>240)
    })
}

test('adding a ribbon cannot attach it to a different archive after an asynchronous scan',async t=>{
    const {ig,src}=await three(t)
    const other=path.dirname(src)+'/other'
    await jpeg(other+'/one.jpg','blue')
    const gate=Promise.withResolvers()
    const started=Promise.withResolvers()
    const glob=fs.glob
    t.mock.method(fs,'glob',async function*(pattern,options){
        if(options.cwd===other){ started.resolve(); await gate.promise }
        yield* glob(pattern,options)
    })
    const pending=assert.rejects(ig.loadImagesAsRibbon(other,'below'),/changed during synchronization/)
    await started.promise
    try { await ig.loadImages(src) } finally { gate.resolve() }
    await pending
    assert.equal(ig.images.length,3)
    assert.equal(ig.location.path,src)
})

test('only adding a nonempty ribbon detaches the saved location and prompts before close',async t=>{
    const {ig,src}=await three(t)
    await ig.saveIndex()
    await ig.loadIndex(src)
    const dir=path.dirname(src)+'/extra'
    await fs.mkdir(dir)
    await ig.loadImagesAsRibbon(dir)
    assert.equal(ig.location.path,src)
    assert.equal(ig.changes,false)
    await jpeg(dir+'/01.jpg','blue')
    await ig.loadImagesAsRibbon(dir)
    assert.equal(ig.location.path,undefined)
    ig.clearJournal()
    const handler=load('features/app').ElectronHost.actions.confirmClose.func
    const confirm=require('node:vm').runInNewContext('('+handler.toString()+')',{
        electron:{ipcRenderer:{sendSync:()=>false}}
    })
    assert.equal(confirm.call(ig),false)
    const fresh=grid()
    await fresh.loadIndex(src)
    assert.equal(fresh.data.order.length,3)
})

const ribbonNames = ig => ig.data.ribbon_order.map(r =>
    ig.data.getImages(r).map(id => ig.images[id].name))

for(const side of ['above','below']){
    test('a ribbon added '+side+' a collection keeps the unsaved main edit and lazy collections',async t=>{
        const {ig,src}=await three(t)
        const extra=path.dirname(src)+'/extra'
        await jpeg(extra+'/04.jpg','green')
        const [first,second,third]=ig.data.order
        ig.crop([first,second])
        ig.saveCollection('Series','current')
        ig.uncrop()
        ig.crop([third])
        ig.saveCollection('Later','current')
        ig.uncrop()
        await ig.saveIndex()
        await ig.loadIndex(src)
        ig.shiftImageUp(third)
        await ig.loadCollection('Series',true)
        await ig.loadImagesAsRibbon(extra,side)
        assert.equal(ig.collection,'Series')
        assert.equal(ig.location.path,undefined)
        const rows=side==='above' ? [['04'],['01','02']] : [['01','02'],['04']]
        assert.deepEqual(ribbonNames(ig),rows)
        await ig.loadCollection('$ALL',true)
        assert.deepEqual(ribbonNames(ig).filter(r=>r[0]!=='04'),[['03'],['01','02']])
        assert.equal(ig.data.order.length,4)
        const out=path.dirname(src)+'/combined'
        await ig.exportIndex({path:out})
        const restored=grid()
        await restored.loadIndex(out)
        assert.deepEqual(ribbonNames(restored),ribbonNames(ig))
        await ig.loadCollection('Later',true)
        assert.deepEqual(ig.data.getImages(),[third])
        await ig.loadCollection('Series',true)
        assert.deepEqual(ribbonNames(ig),rows)
        assert.equal(ig.location.path,undefined)
    })
}

test('repeated imports preserve every source index even after uncropping',async t=>{
    const {ig,src}=await three(t)
    await ig.saveIndex()
    await ig.loadIndex(src)
    ig.crop([ig.current])
    const roots=[src]
    for(const n of ['04','05']){
        const dir=path.dirname(src)+'/card '+n
        roots.push(dir)
        await jpeg(dir+'/'+n+'.jpg','blue')
        const other=grid()
        await other.loadImages(dir)
        await other.saveIndex()
        await ig.loadImagesAsRibbon(dir,'above')
    }
    ig.uncrop()
    assert.equal(ig.data.getImages().length,5)
    for(const root of roots){
        const index=root+'/.ImageGrid'
        const before=await fs.readdir(index)
        for(const method of ['exportIndex','exportImages']){
            await assert.rejects(ig[method]({path:index,'clean-target':true}),/source/)
        }
        assert.deepEqual(await fs.readdir(index),before)
        const read=grid()
        await read.loadIndex(root)
        assert.equal(read.data.order.length,root===src ? 3 : 1)
    }
})

for(const side of ['above','below']){
    test('Undo and Redo move only the original frames after importing '+side,async t=>{
        const {ig,src}=await three(t)
        const extra=path.dirname(src)+'/extra'
        await jpeg(extra+'/04.jpg','green')
        await jpeg(extra+'/05.jpg','blue')
        ig.focusImage(ig.data.order[1])
        ig.shiftImageLeft()
        await ig.loadImagesAsRibbon(extra,side)
        const layout=ig.data.ribbon_order.slice()
        const previous=ig.data.order.slice()
        const expected=side==='above' ? [['04','05'],['01','02','03']] : [['01','02','03'],['04','05']]
        for(let i=0;i<3;i++){
            ig.undo()
            assert.deepEqual(ig.data.ribbon_order,layout)
            assert.deepEqual(ribbonNames(ig),expected)
            ig.redo()
            assert.deepEqual(ig.data.ribbon_order,layout)
            assert.deepEqual(ig.data.order,previous)
        }
        ig.undo()
        const out=path.dirname(src)+'/output'
        await ig.exportIndex({path:out})
        const check=grid()
        await check.loadIndex(out)
        assert.deepEqual(ribbonNames(check),expected)
    })
}

for(const side of ['above','below']){
    for(const direction of ['Up','Down']){
        test('vertical '+direction+' restores a deleted ribbon after importing '+side,async t=>{
            const {ig,src}=await three(t)
            const extra=path.dirname(src)+'/extra'
            await jpeg(extra+'/04.jpg','green')
            const first=ig.data.order[0]
            ig[direction==='Down' ? 'shiftImageUp' : 'shiftImageDown'](first)
            ig.focusImage(first)
            const original=ig.data.ribbon_order.slice()
            const before=ribbonNames(ig)
            ig['shiftImage'+direction]()
            assert.deepEqual(ribbonNames(ig),[['01','02','03']])
            await ig.loadImagesAsRibbon(extra,side)
            const imported=ig.data.ribbon_order.slice()
            const expected=ribbonNames(ig)
            const added=ig.data.ribbon_order.find(id=>!original.includes(id))
            const restored=side==='above' ? [added,...original] : [...original,added]
            for(let i=0;i<3;i++){
                ig.undo()
                assert.deepEqual(ribbonNames(ig),side==='above' ? [['04'],...before] : [...before,['04']])
                assert.deepEqual(ig.data.ribbon_order,restored)
                ig.redo()
                assert.deepEqual(ribbonNames(ig),expected)
                assert.deepEqual(ig.data.ribbon_order,imported)
            }
            const out=path.dirname(src)+'/output'
            await ig.exportIndex({path:out})
            const check=grid()
            await check.loadIndex(out)
            assert.deepEqual(ribbonNames(check),expected)
        })
    }
}

test('Redo skips an import between the source and destination ribbons',async t=>{
    const {ig,src}=await three(t)
    const extra=path.dirname(src)+'/extra'
    await jpeg(extra+'/04.jpg','green')
    const [first,second,third]=ig.data.order
    ig.shiftImageUp(first)
    ig.focusImage(third)
    ig.shiftImageUp(second)
    await ig.loadImagesAsRibbon(extra,'above')
    assert.deepEqual(ribbonNames(ig),[['01','02'],['04'],['03']])
    ig.undo()
    assert.deepEqual(ribbonNames(ig),[['01'],['04'],['02','03']])
    ig.redo()
    assert.deepEqual(ribbonNames(ig),[['01','02'],['04'],['03']])
})
