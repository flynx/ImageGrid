const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

const scripts = path.resolve(__dirname, '../../Archive/media/img/my/work')
function fixture(t){
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ig archive '))
	t.after(() => fs.rmSync(cwd, {force:true, recursive:true}))
	const file = name => path.join(cwd, name)
	const write = (name, data) => {
		fs.mkdirSync(path.dirname(file(name)), {recursive:true})
		fs.writeFileSync(file(name), data, {mode:0o755}) }
	const read = name => fs.readFileSync(file(name), 'utf8')
	const run = (script, ...args) => {
		// First launch of a fresh executable fixture can take >15 s on macOS.
		const timeout = process.platform === 'darwin' && fs.existsSync(file('bin')) ? 60000 : 15000
		const result = spawnSync('bash', [path.join(scripts,script+'.sh'), ...args], {
			cwd, timeout, encoding:'utf8',
			env:{...process.env,PATH:file('bin')+':'+process.env.PATH} })
		assert.ifError(result.error)
		return result }
	return {file, write, read, run}
}
const unix = {skip:process.platform === 'win32'}
const {migratePreviewLog, migrateSourceFile} = require(path.join(scripts,'process-archive.cjs'))
const {migrateLegacyCard} = require(path.join(scripts,'transfer.cjs'))

test('a camera JPEG copy can succeed without claiming that an index was built', unix, t => {
	const {file,read,write,run} = fixture(t)
	write('camera/DCIM/frame.JPG','original')
	write('bin/ig','#!/bin/sh\nexit 32\n')
	const p = run('sync-flash','--cp','--no-compress','camera','JPEG')
	assert.equal(p.status,0,p.stderr)
	assert.match(p.stderr,/No index was built/)
	assert.match(p.stdout,/Card transfer complete/)
	assert.doesNotMatch(p.stdout,/Archive complete/)
	const dir = fs.readdirSync(file('.')).find(n=>n.startsWith('- '))
	assert.equal(read(dir+'/DCIM/frame.JPG'),'original')
	assert.equal(fs.existsSync(file(dir+'/.ImageGrid')),false)
})

test('legacy card comparison never invents or publishes a receipt', t => {
	const {file,write} = fixture(t)
	const card = '- 20250102 - Trip/20250102.001'
	write(card+'/a.jpg','original')
	write('camera/a.jpg','original')
	const before = fs.readdirSync(file('.'),{recursive:true})
	assert.equal(migrateLegacyCard(file(card)),null)
	assert.throws(()=>migrateLegacyCard(file(card),file(card)),/independent/)
	assert.throws(()=>migrateLegacyCard(file(card),path.parse(file(card)).root),/independent/)
	const receipt = migrateLegacyCard(file(card),file('camera'))
	assert.equal(receipt.name,'20250102.001')
	assert.equal(receipt.multi,'yes')
	assert.equal(receipt.title,'Trip')
	assert.match(receipt.hash,/^[a-f0-9]{64}$/)
	assert.deepEqual(migrateLegacyCard(file(card),file('camera')),receipt)
	assert.deepEqual(fs.readdirSync(file('.'),{recursive:true}),before)
	write('camera/a.jpg','modified')
	assert.throws(()=>migrateLegacyCard(file(card),file('camera')),/differs/)
})

test('resolve old ExifTool paths only for an unambiguous RAW', t => {
	const {file,write} = fixture(t)
	const root = file('shoot')
	const name = path.join('card','DCIM','IMG.ARW')
	const src = path.join(root,name)
	write('shoot/card/DCIM/IMG.ARW','photo')
	for(const recorded of [name,'./card/DCIM/IMG.ARW','././shoot/card/DCIM/IMG.ARW']){
		assert.equal(migrateSourceFile(root,src,recorded),name) }
	for(const recorded of [null,'./../shoot/card/DCIM/IMG.ARW','./another/card/DCIM/IMG.ARW']){
		assert.equal(migrateSourceFile(root,src,recorded),null) }
	assert.throws(()=>migrateSourceFile(root,file('outside.ARW'),'../outside.ARW'),/inside/)
	write('shoot/shoot/card/DCIM/IMG.ARW','different')
	assert.throws(()=>migrateSourceFile(root,src,'./shoot/card/DCIM/IMG.ARW'),/Ambiguous/)
	assert.throws(()=>migrateSourceFile(root,path.join(root,'shoot',name),'./shoot/card/DCIM/IMG.ARW'),/Ambiguous/)
})

test('reuse the original shell template’s EXIF and preview without rewriting either', unix, async t => {
	const {file,write,run} = fixture(t)
	const exif = (...args) => spawnSync('exiftool',args,{cwd:file('.')})
	if(exif('-ver').error?.code === 'ENOENT'){ return t.skip('Requires ExifTool') }
	const sharp = require('sharp')
	const source = '././shoot/card/DCIM/IMG.tiff'
	const jpg = 'shoot/card/preview (RAW)/IMG.jpg'
	const json = 'shoot/card/metadata/IMG.json'
	const pixels = sharp({create:{width:24,height:24,channels:3,background:'red'}})
	write(source,await pixels.clone().tiff().toBuffer())
	write('embedded.jpg',await pixels.jpeg().toBuffer())
	const embed = exif('-overwrite_original','-PreviewImage<=embedded.jpg',source)
	assert.equal(embed.status,0,embed.stderr.toString())
	const output = '%-:1d/preview (RAW)/%f.jpg'
	const old = exif('-b','-previewimage','-w',output,
		'-execute','-FileModifyDate<DateTimeOriginal','-addtagsfromfile','@','-srcfile',output,
		'-all>all','-xmp','-overwrite_original','-execute','-j','-G','-w','%-:1d/metadata/%f.json',
		'-common_args','--ext','jpg','-r','././shoot/')
	assert.equal(old.status,0,old.stderr.toString())
	const originals = [source,json,jpg].map(name=>fs.readFileSync(file(name)))
	assert.equal(JSON.parse(originals[1])[0].SourceFile,source)
	const processShoot = () => run('process-archive','--skip-cache','shoot')
	for(let i=0;i<2;i++){
		const p = processShoot()
		assert.equal(p.status,0,p.stderr)
		assert.deepEqual(fs.readdirSync(file('shoot/card/metadata')),['IMG.json'])
		assert.deepEqual(fs.readdirSync(file('shoot/card/preview (RAW)')),['IMG.jpg'])
		assert.deepEqual([source,json,jpg].map(name=>fs.readFileSync(file(name))),originals) }
	write(jpg,'edited')
	const failed = processShoot()
	assert.notEqual(failed.status,0)
	assert.match(failed.stderr,/Existing preview differs/)
	assert.equal(fs.readFileSync(file(jpg),'utf8'),'edited')
})

test('collect previews twice without replacing legacy backups, originals or numbered files', unix, t => {
	const {file,write,read,run} = fixture(t)
	const dest = 'shoot/all/preview (RAW)/'
	const names = ['IMG.jpg','IMG.jpg.~1~','IMG_1.jpg']
	for(const name of names){ write(dest+name, name) }
	for(const name of ['card A','card B']){ write('shoot/'+name+'/preview (RAW)/IMG.jpg', name) }
	function collect(...opts){
		const p = run('process-archive', ...opts, '--common-previews','all',file('shoot'))
		assert.equal(p.status,0,p.stderr) }
	assert.equal(run('process-archive','--skip-all','--common-previews','all','shoot').status,0)
	assert.deepEqual(fs.readdirSync(file(dest)).sort(), names)
	const log = file('shoot/all/.imagegrid-previews.jsonl')
	assert.equal(migratePreviewLog(log).size,0)
	assert.equal(fs.existsSync(log),false)
	for(let i=0; i<2; i++){
		collect('--skip-archive','--skip-cache')
		assert.equal(migratePreviewLog(log).size,2)
		for(const name of names){ assert.equal(read(dest+name),name) }
		assert.deepEqual(fs.readdirSync(file(dest)).map(name=>read(dest+name)).sort(),
			[...names,'card A','card B'].sort()) }
	write('shoot/card A/preview (RAW)/IMG.jpg','edited')
	assert.equal(read(dest+'IMG_2.jpg'),'card A')
})
test('skip-all, missing inputs, escaped paths, symlink destinations and cache errors', unix, t => {
	const {file,write,run} = fixture(t)
	write('shoot/card/preview (RAW)/x.jpg','x')
	write('bin/ig','#!/bin/sh\nexit 31\n')
	fs.symlinkSync(file('bin'),file('shoot/link'))
	for(const args of [['--skip-archive','shoot'],['missing'],
			['--skip-archive','--skip-cache','--common-previews','../bad','shoot'],
			['--skip-archive','--skip-cache','--common-previews','link','shoot']]){
		assert.notEqual(run('process-archive',...args).status,0, args.join(' ')) }
	assert.deepEqual(fs.readdirSync(file('bin')),['ig'])
})

test('a failed second card cannot start processing, resume checks content and keeps card one', unix, t => {
	const {file,write,read,run} = fixture(t)
	write('drives/first/DCIM/file 1.JPG','first')
	write('drives/first/.hidden','hidden')
	write('drives/second/DCIM/file 1.JPG','second')
	const args = ['-m','--cp','--verify','--no-compress','-b',file('drives')]
	const sync = (...rest) => run('sync-flash',...args,...rest)
	const first = sync('first','Test')
	assert.equal(first.status,0,first.stderr)
	const shoot = fs.readdirSync(file('.')).find(n=>n.startsWith('- '))
	const files = () => fs.readdirSync(file(shoot))
	const cards = () => files().filter(n=>!n.startsWith('.'))
	assert.equal(read(shoot+'/'+cards()[0]+'/.hidden'),'hidden')
	write('bin/cp','#!/bin/sh\nexit 32\n')
	const failed = sync('--last','second','Test')
	assert.notEqual(failed.status,0)
	assert.doesNotMatch(failed.stdout,/Archive complete|Card transfer complete/)
	const pending = file(shoot+'/'+files().find(n=>n.startsWith('.ig-pending-')))
	const retry = card => sync('--last','--resume',pending,card,'Test')
	assert.notEqual(retry('first').status,0)
	write('bin/cp','#!/bin/sh\nmkdir -p "$3/DCIM"\necho wrong > "$3/DCIM/file 1.JPG"\n')
	assert.match(retry('second').stderr,/Verification failed/)
	assert.equal(cards().length,1)
	fs.unlinkSync(file('bin/cp'))
	const done = retry('second')
	assert.equal(done.status,0,done.stderr)
	assert.deepEqual(cards().filter(n=>/^\d/.test(n)).map(n=>read(shoot+'/'+n+'/DCIM/file 1.JPG')),['first','second'])
	assert.equal(files().filter(n=>n.startsWith('.ig-verified-')).length,2)
})

test('compression keeps originals, quotes filenames and reports existing output', unix, t => {
	const {write,read,run} = fixture(t)
	const name = 'shoot/quote"$ (a)\n01.ARW'
	write(name,'original')
	const args = ['compress-archive','--gzip','shoot']
	const first = run(...args)
	assert.equal(first.status,0,first.stderr)
	assert.equal(read(name),'original')
	assert.notEqual(run(...args).status,0)
	assert.equal(read(name),'original')
})

test('EXIF update refuses ambiguous sources and preserves unrelated sidecars', unix, t => {
	const {write,read,run} = fixture(t)
	write('shoot/preview/a.jpg','photo')
	write('shoot/preview/old.exv','notes')
	write('shoot/card 1/a.ARW','a')
	write('shoot/card 2/a.ARW','b')
	assert.match(run('update-exif','--raw','shoot').stderr,/ambiguous/)
	assert.equal(read('shoot/preview/a.jpg'),'photo')
	assert.equal(read('shoot/preview/old.exv'),'notes')
})

test('resume finishes an interrupted receipt without recopying a published card', unix, t => {
	const {file,write,run} = fixture(t)
	write('drive/one.jpg','one')
	const sync = (...opts)=>run('sync-flash','-m','--cp',...opts,'drive','Same')
	assert.equal(sync().status,0)
	const shoot = fs.readdirSync(file('.')).find(n=>n.startsWith('- '))
	const files = () => fs.readdirSync(file(shoot))
	const record = files().find(n=>n.startsWith('.ig-verified-'))
	const pending = file(shoot+'/'+record.replace('verified','pending'))
	fs.renameSync(file(shoot+'/'+record),pending)
	write('bin/cp','#!/bin/sh\nexit 55\n')
	assert.equal(sync('--resume',pending).status,0)
	const card = files().find(n=>/^\d{8}\.001$/.test(n))
	assert.ok(card)
	assert.deepEqual(files().sort(),['.ig-multi-open',record,card].sort())
	assert.equal(fs.readFileSync(file(shoot+'/'+card+'/one.jpg'),'utf8'),'one')
})

test('resume refuses a hard link to an existing photo', unix, t => {
	const {file,write,read,run} = fixture(t)
	write('drive/one.jpg','incoming')
	write('vault/original.jpg','keep me')
	write('bin/cp','#!/bin/sh\nexit 55\n')
	const sync = (...opts)=>run('sync-flash','--cp','--no-compress',...opts,'drive','Safe')
	assert.notEqual(sync().status,0)
	const staging = fs.readdirSync(file('.')).find(n=>n.startsWith('.ig-pending-'))
	fs.linkSync(file('vault/original.jpg'),file(staging+'/card/one.jpg'))
	fs.unlinkSync(file('bin/cp'))
	assert.match(sync('--resume',file(staging)).stderr,/Unexpected entry/)
	assert.equal(read('vault/original.jpg'),'keep me')
})

test('process and compress a shoot by its original dash-prefixed folder name', unix, t => {
	const {write,read,run} = fixture(t)
	const shoot = '- 20261231.001 - Trip'
	write(shoot+'/card/preview (RAW)/a.jpg','photo')
	write(shoot+'/card/a.ARW','raw')
	const result = run('process-archive','--skip-archive','--skip-cache','-c',shoot)
	assert.equal(result.status,0,result.stderr)
	assert.equal(read(shoot+'/preview (RAW)/a.jpg'),'photo')
	const compressed = run('compress-archive','--gzip',shoot)
	assert.equal(compressed.status,0,compressed.stderr)
	assert.equal(read(shoot+'/card/a.ARW'),'raw')
	assert.notEqual(run('process-archive','--skip-all','--typo').status,0)
})

test('gathering previews cannot append through a hard link to a previous log', unix, t => {
	const {file,write,read,run} = fixture(t)
	write('shoot/card/preview (RAW)/a.jpg','photo')
	const log = 'shoot/.imagegrid-previews.jsonl'
	const args = ['process-archive','--skip-archive','--skip-cache','-c','shoot']
	assert.equal(run(...args).status,0)
	fs.linkSync(file(log),file('snapshot.jsonl'))
	const before = read('snapshot.jsonl')
	write('shoot/card/preview (RAW)/b.jpg','new')
	const result = run(...args)
	assert.notEqual(result.status,0)
	assert.match(result.stderr,/preview log/)
	assert.equal(read('snapshot.jsonl'),before)
	assert.deepEqual(fs.readdirSync(file('shoot/preview (RAW)')),['a.jpg'])
})

test('resizing never adopts an unrelated preview and detects changed files on retry', unix, t => {
	const {file, write, read, run} = fixture(t)
	const dest = 'shoot/preview (RAW)/'
	write('shoot/hi-res (RAW)/a.jpg','new')
	write(dest+'a.jpg','old')
	write('bin/vips', '#!/bin/sh\ncp "$2" "${3%%\\[*}"\n')
	const resize = () => {
		const p = run('process-archive','--skip-archive','--skip-cache','shoot')
		assert.equal(p.status, 0, p.stderr)
	}
	resize()
	resize()
	assert.deepEqual(fs.readdirSync(file(dest)).sort(),['a.jpg','a_1.jpg'])
	assert.equal(read(dest+'a.jpg'),'old')
	assert.equal(read(dest+'a_1.jpg'),'new')
	write(dest+'a_1.jpg','edited')
	resize()
	assert.equal(read(dest+'a_1.jpg'),'edited')
	assert.equal(read(dest+'a_2.jpg'),'new')
})
