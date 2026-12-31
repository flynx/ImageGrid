// Requires Node 24, installed Viewer dependencies, Bash, cp and rsync.
// A local ig recorder captures the requested index path. No real archive is used.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const scripts = path.resolve(__dirname, '../../Archive/media/img/my/work')
const unix = { skip: process.platform === 'win32' }

async function fixture(t) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ig-review-')))
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}))
    const at = (...args) => path.join(dir, ...args)
    const write = (name, data) => {
        fs.mkdirSync(path.dirname(at(name)), {recursive: true})
        fs.writeFileSync(at(name), data, {mode: 0o755})
    }
    const sharp = require('sharp')
    for (const [card, color] of [['A','red'], ['B','blue']]) {
        const image = await sharp({create: {width: 12, height: 12, channels: 3, background: color}}).jpeg().toBuffer()
        write(card + '/preview (RAW)/' + card + '.jpg', image)
    }
    write('bin/ig', '#!/bin/sh\n[ "$1" = init ] || exit 44\nprintf "%s\\n" "$2" >> "$PWD/indexed"\n')
    const run = (script, args, input = '', overrides = {}) => {
        const p = spawnSync('bash', [path.join(scripts, script + '.sh'), ...args], {
            // First launch of the temporary ig or rsync script can take >15 s on macOS.
            cwd: dir, encoding: 'utf8', input, timeout: process.platform === 'darwin' ? 60000 : 15000,
            env: {...process.env, HOME: dir, TZ: 'UTC',
                PATH: [at('bin'), path.dirname(process.execPath), process.env.PATH].join(path.delimiter),
                ...overrides}
        })
        assert.ifError(p.error)
        return p
    }
    const shoot = () => at(fs.readdirSync(dir).find(n => n.startsWith('- ')))
    return {at, write, run, shoot}
}

test('A1 A retry can finish after rsync left a partial temporary file', unix, async t => {
    const {at, write, run, shoot} = await fixture(t)
    if (spawnSync('rsync',['--version']).error?.code === 'ENOENT') return t.skip('Requires rsync')
    const opts = ['--multi', '--no-compress']
    // Emulate only the interrupted first copy. Retry with the real rsync.
    write('bin/rsync', [
        '#!/bin/bash',
        'for dest in "$@"; do :; done',
        'mkdir -p "$dest/preview (RAW)"',
        'printf partial > "$dest/preview (RAW)/.A.jpg.R4nD0m"',
        'exit 23'
    ].join('\n'))
    const first = run('sync-flash', [...opts, './A', 'Trip'])
    assert.notEqual(first.status, 0)
    const pending = path.join(shoot(), fs.readdirSync(shoot()).find(n => n.startsWith('.ig-pending-')))
    assert.ok(fs.existsSync(path.join(pending, 'card/preview (RAW)/.A.jpg.R4nD0m')))
    fs.unlinkSync(at('bin/rsync'))
    const retry = run('sync-flash', [...opts, '--resume', pending, './A', 'Trip'])
    assert.equal(retry.status, 0, retry.stderr)
    const receipt = path.join(shoot(),fs.readdirSync(shoot()).find(n => n.startsWith('.ig-verified-')))
    const old = fs.readdirSync(receipt).find(n => n.startsWith('.previous-'))
    assert.equal(fs.readFileSync(path.join(receipt,old,'card/preview (RAW)/.A.jpg.R4nD0m'),'utf8'),'partial')
    const target = fs.readdirSync(shoot()).find(n => /^\d{8}\.\d+$/.test(n))
    const preview = path.join(shoot(), target, 'preview (RAW)')
    assert.deepEqual(fs.readdirSync(preview), ['A.jpg'])
    assert.deepEqual(fs.readFileSync(path.join(preview, 'A.jpg')), fs.readFileSync(at('A/preview (RAW)/A.jpg')))
})

test('A2 One interactive multi-card session crossing midnight indexes both cards', unix, async t => {
    const {at, write, run} = await fixture(t)
    // Fix the two transfer processes to neighbouring dates without changing the OS clock.
    write('clock.cjs', [
        "if (process.argv[1]?.endsWith('/transfer.cjs')) {",
        "    const instant = process.argv[2].endsWith('/A') ? '2026-12-31T23:59:59Z' : '2027-01-01T00:00:01Z'",
        "    const fixed = Date.parse(instant)",
        "    global.Date = class extends Date {",
        "        constructor(...args) { super(...(args.length ? args : [fixed])) }",
        "        static now() { return fixed }",
        "    }",
        "}"
    ].join('\n'))
    const result = run('sync-flash', ['--interactive', '--cp', '--no-compress'],
        './A\nTrip\ny\ny\n./B\nn\n', {NODE_OPTIONS: '--require="' + at('clock.cjs') + '"'})
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout,/Indexed preview directories: 1/)
    assert.match(result.stdout,/Card transfer complete/)
    const indexed = fs.readFileSync(at('indexed'), 'utf8').trim().split('\n')
    assert.equal(indexed.length, 1)
    assert.deepEqual(fs.readdirSync(indexed[0]).sort(), ['A.jpg', 'B.jpg'], result.stdout)
})

test('A3 After a second-card read failure, direct processing must not index only the first card', unix, async t => {
    if (process.getuid() === 0) return t.skip('Requires an unprivileged user')
    const {at, run, shoot} = await fixture(t)
    const opts = ['--multi', '--cp', '--no-compress']
    const first = run('sync-flash', [...opts, './A', 'Trip'])
    assert.equal(first.status, 0, first.stderr)
    const file = at('B/preview (RAW)/B.jpg')
    fs.chmodSync(file, 0)
    const failure = run('sync-flash', [...opts, '--last', './B', 'Trip'])
    fs.chmodSync(file, 0o644)
    assert.notEqual(failure.status, 0)
    assert.match(failure.stderr, /EACCES/)
    const direct = run('process-archive', ['-c', shoot()])
    assert.equal(fs.existsSync(at('indexed')), false, 'Called ig init with the first card after failure on B')
    assert.notEqual(direct.status, 0)
})

test('A4 A changed TIFF must not silently reuse the old extracted JPEG', unix, async t => {
    if (spawnSync('exiftool',['-ver']).error?.code === 'ENOENT') return t.skip('Requires ExifTool')
    const {at,run} = await fixture(t)
    const sharp = require('sharp')
    const src = at('shoot/card/DCIM/frame.tiff')
    fs.mkdirSync(path.dirname(src), {recursive:true})
    const update = async card => {
        const jpg = at(card,'preview (RAW)',card+'.jpg')
        await sharp(jpg).tiff().toFile(src)
        const embed = spawnSync('exiftool',['-overwrite_original','-PreviewImage<='+jpg,src],{encoding:'utf8'})
        assert.equal(embed.status,0,embed.stderr)
        const read = spawnSync('exiftool',['-b','-PreviewImage',src])
        assert.equal(read.status,0)
        const pixel = await sharp(read.stdout).raw().toBuffer()
        assert.ok(card === 'A' ? pixel[0]>240 && pixel[2]<15 : pixel[2]>240 && pixel[0]<15)
        return run('process-archive',['-c',at('shoot')])
    }
    const a = await update('A')
    assert.equal(a.status,0,a.stderr)
    const again = run('process-archive',['-c',at('shoot')])
    assert.equal(again.status,0,again.stderr)
    const b = await update('B')
    if(b.status!==0) {
        assert.match(b.stderr,/RAW source changed/)
        assert.equal(fs.readFileSync(at('indexed'),'utf8').trim().split('\n').length,2)
        assert.match(b.stderr,/source|changed|different|preview/i)
        return
    }
    const common = at('shoot','preview (RAW)')
    const colors = []
    for(const entry of fs.readdirSync(common).filter(n=>/\.jpe?g$/i.test(n))) {
        const rgb = await sharp(path.join(common,entry)).raw().toBuffer()
        colors.push([...rgb.subarray(0,3)])
    }
    assert.ok(colors.some(c=>c[0]<15 && c[2]>240),'No updated blue JPEG in ' + JSON.stringify(colors))
})

for(const fault of ['missing','changed','receipt missing']){
    test('multi-card import stops before indexing when the earlier card is incomplete: '+fault,unix,async t=>{
        const {at,run,shoot}=await fixture(t)
        const options=['--multi','--cp','--no-compress']
        const first=run('sync-flash',[...options,'./A','Trip'])
        assert.equal(first.status,0,first.stderr)
        const entry=prefix=>path.join(shoot(),fs.readdirSync(shoot()).find(n=>prefix.test(n)))
        const card=entry(/^\d{8}\.001$/)
        const receipt=entry(/^\.ig-verified-/)
        const file=path.join(card,'preview (RAW)/A.jpg')
        const original=fs.readFileSync(file)
        if(fault==='missing') fs.renameSync(card,at('offline'))
        if(fault==='changed') fs.writeFileSync(file,Buffer.alloc(original.length))
        if(fault==='receipt missing') fs.renameSync(receipt,at('offline'))
        const finish=()=>run('sync-flash',[...options,'--last','./B','Trip'])
        const failed=finish()
        assert.notEqual(failed.status,0,failed.stdout)
        assert.ok(!fs.existsSync(at('indexed')))
        assert.ok(fs.existsSync(path.join(shoot(),'.ig-multi-open')))
        if(fault==='missing') fs.renameSync(at('offline'),card)
        if(fault==='changed') fs.writeFileSync(file,original)
        if(fault==='receipt missing') fs.renameSync(at('offline'),receipt)
        const done=finish()
        assert.equal(done.status,0,done.stderr)
        assert.deepEqual(fs.readdirSync(path.join(shoot(),'preview (RAW)')).sort(),['A.jpg','B.jpg'])
    })
}

test('removing a card together with its receipt must not hide an incomplete shoot',unix,async t=>{
    const {at,run,shoot}=await fixture(t)
    const opts=['--multi','--cp','--no-compress']
    assert.equal(run('sync-flash',[...opts,'./A','Trip']).status,0)
    for(const n of fs.readdirSync(shoot()).filter(n=>n!=='.ig-multi-open')){
        fs.renameSync(path.join(shoot(),n),at(n.startsWith('.')?'receipt':'card'))
    }
    const last=run('sync-flash',[...opts,'--last','./B','Trip'])
    assert.notEqual(last.status,0,last.stdout)
    assert.ok(!fs.existsSync(at('indexed')))
})

test('last card without --multi must not bypass an open shoot of the same title',unix,async t=>{
    const {at,run,shoot}=await fixture(t)
    const opts=['--cp','--no-compress']
    assert.equal(run('sync-flash',[...opts,'--multi','./A','Trip']).status,0)
    const last=run('sync-flash',[...opts,'--last','./B','Trip'])
    assert.notEqual(last.status,0,last.stdout)
    assert.match(last.stderr,/--multi/)
    assert.ok(!fs.existsSync(at('indexed')))
    assert.ok(fs.existsSync(path.join(shoot(),'.ig-multi-open')))
})

test('the last card must continue an accessible open shoot',unix,async t=>{
    const {at,run,shoot}=await fixture(t)
    const opts=['--multi','--cp','--no-compress']
    assert.equal(run('sync-flash',[...opts,'./A','Trip']).status,0)
    const original=shoot()
    fs.renameSync(original,at('offline'))
    const last=run('sync-flash',[...opts,'--last','./B','Trip'])
    assert.notEqual(last.status,0)
    assert.match(last.stderr,/No open multi-card shoot/)
    assert.ok(!fs.existsSync(original))
    assert.ok(!fs.existsSync(at('indexed')))
})

for(const change of ['missing first', 'altered last', 'invalid receipt']){
    test('final confirmation rechecks all cards and keeps markers after failure: '+change,unix,async t=>{
        const {at,run,shoot}=await fixture(t)
        for(const name of ['A','B']){
            const p=run('sync-flash',['--multi','--cp','--no-compress','./'+name,'Trip'])
            assert.equal(p.status,0,p.stderr)
        }
        const dir=shoot()
        const open=path.join(dir,'.ig-multi-open')
        const before=fs.readdirSync(open).sort()
        assert.equal(before.length,2)
        const cards=fs.readdirSync(dir).filter(name=>/^\d{8}\.\d+$/.test(name)).sort()
        const target=change==='missing first' ? path.join(dir,cards[0])
            : change==='altered last' ? path.join(dir,cards[1],'preview (RAW)','B.jpg')
            : path.join(dir,before[1],'transfer.json')
        const backup=at('unchanged')
        fs.renameSync(target,backup)
        if(change!=='missing first') fs.writeFileSync(target,'{}')
        const finish=()=>spawnSync(process.execPath,[path.join(scripts,'transfer.cjs'),'--finish',dir],
            {cwd:at(),encoding:'utf8',timeout:10000})
        const failure=finish()
        assert.notEqual(failure.status,0)
        assert.deepEqual(fs.readdirSync(open).sort(),before)
        assert.notEqual(run('process-archive',['-c',dir]).status,0)
        assert.ok(!fs.existsSync(at('indexed')))
        fs.renameSync(backup,target)
        const retry=finish()
        assert.equal(retry.status,0,retry.stderr)
        assert.equal(run('process-archive',['-c',dir]).status,0)
        assert.deepEqual(fs.readdirSync(path.join(dir,'preview (RAW)')).sort(),['A.jpg','B.jpg'])
    })
}

test('a failed first read leaves no verified card for --last to continue',unix,async t=>{
    const {at,run}=await fixture(t)
    fs.mkdirSync(at('empty'))
    const opts=['--multi','--cp','--no-compress']
    assert.notEqual(run('sync-flash',[...opts,'./empty','Trip']).status,0)
    const result=run('sync-flash',[...opts,'--last','./B','Trip'])
    assert.notEqual(result.status,0)
    assert.ok(!fs.existsSync(at('indexed')))
})

for(const fault of ['offline','empty replacement','different receipts']){
    test('an interactive prompt cannot restart the shoot: '+fault,unix,async t=>{
        const {at,run,write}=await fixture(t)
        write('interrupt.cjs', [
            "if(process.argv[1]?.endsWith('/transfer.cjs') && process.argv[7]){",
            "    const fs=require('node:fs'), path=require('node:path')",
            "    const dir=process.argv[7]",
            "    fs.renameSync(dir,'offline')",
            "    if(process.env.FAULT!=='offline'){",
            "        fs.mkdirSync(path.join(dir,'.ig-multi-open'),{recursive:true})",
            "        if(process.env.FAULT==='different receipts'){",
            "            fs.cpSync('offline',dir,{recursive:true})",
            "            const id=fs.readdirSync(path.join(dir,'.ig-multi-open'))[0]",
            "            for(const base of [dir,path.join(dir,'.ig-multi-open')])",
            "                fs.renameSync(path.join(base,id),path.join(base,'.ig-verified-Other'))",
            "        }",
            "    }",
            "}"
        ].join('\n'))
        const result=run('sync-flash',['--interactive','--cp','--no-compress'],
            './A\nTrip\ny\ny\n./B\nn\n',{NODE_OPTIONS:'--require="'+at('interrupt.cjs')+'"',FAULT:fault})
        assert.notEqual(result.status,0,result.stdout)
        assert.match(result.stderr,/No open multi-card shoot|Active shoot changed/)
        assert.doesNotMatch(result.stdout,/Archive complete|Card transfer complete/)
        assert.ok(!fs.existsSync(at('indexed')))
        assert.ok(fs.existsSync(at('offline','.ig-multi-open')))
        assert.ok(!fs.readdirSync(at()).some(n=>n.startsWith('- ')) || fault!=='offline')
    })
}
