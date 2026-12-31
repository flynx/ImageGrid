const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const readline = require('node:readline')
const {execFileSync} = require('node:child_process')
const {finish} = require('./transfer.cjs')

function cardPath(drive, base){
	// Windows otherwise resolves E: against that drive's last working directory.
	if(process.platform === 'win32' && /^[a-z]:$/i.test(drive)){ drive += '\\' }
	const explicit = path.isAbsolute(drive) || /^\.{1,2}[\\/]/.test(drive)
	let candidates = [drive]
	if(!explicit && base){ candidates = [path.join(base,drive)] }
	else if(!explicit && process.platform !== 'win32'){
		for(const mount of ['/Volumes','/cygdrive','/run/media/'+os.userInfo().username,
				'/mnt',path.join(os.homedir(),'mnt')]){
			candidates.push(path.join(mount,drive)) } }
	for(const name of candidates){
		if(fs.lstatSync(name,{throwIfNoEntry:false})?.isDirectory()){
			return path.resolve(name) } }
	throw Error('Card directory not found: '+drive)
}

function parse(args, shell){
	const opts = {method:shell && process.platform !== 'win32' ? 'rsync' : 'native',
		drive:'', title:'', resume:'', multi:'', last:'', interactive:'', compress:!!shell}
	const positional = []
	let title
	for(let i=0; i<args.length; i++){
		const arg = args[i]
		function value(){
			if(!args[++i] || /^-[^ ]/.test(args[i])){ throw Error('Missing value for '+arg) }
			return args[i] }
		switch(arg){
			case '-h': case '-help': case '--help':
				console.log('Usage: ig archive import [options] DRIVE [TITLE]')
				console.log('  -i, --interactive       ask for each card and the shoot title')
				console.log('  -b, --base DIR          resolve a mount name under DIR')
				console.log('  --to DIR                use this existing archive directory')
				console.log('  --title TITLE           set the shoot title')
				console.log('  -m, --multi             group cards under one date and title')
				console.log('  -l, --last              finish an existing --multi shoot after this card')
				console.log('  --resume DIR            retry a pending copy using the original card')
				console.log('  --copy-only             verify and publish copies without processing')
				console.log('  --jpeg                  index camera JPEGs')
				console.log(shell ? '  --no-compress           skip filesystem compression'
					: '  --compress              request filesystem compression')
				console.log('  --cp or --rsync         choose an external copier')
				console.log('  --verify                verification is always enabled')
				return
			case '-i': case '--interactive': opts.interactive = 'yes'; break
			case '-m': case '-multi': case '--multi': opts.multi = 'yes'; break
			case '-l': case '-last': case '--last': opts.last = 'yes'; break
			case '-b': case '-base': case '--base': opts.base = value(); break
			case '--to': opts.destination = fs.realpathSync(value()); break
			case '--title': title = value(); break
			case '--resume': opts.resume = value(); break
			case '-cp': case '--cp': opts.method = 'cp'; break
			case '-rsync': case '--rsync': opts.method = 'rsync'; break
			case '-verify': case '--verify': break
			case '-compress': case '--compress': opts.compress = !shell; break
			case '--no-compress': opts.compress = false; break
			case '--copy-only': opts.copyOnly = true; break
			case '--jpeg': opts.jpeg = true; break
			case '--': positional.push(...args.slice(i+1)); i = args.length; break
			default:
				if(arg.startsWith('-')){ throw Error('Unknown option: '+arg) }
				positional.push(arg) } }
	if(positional.length > 2 || (title && positional.length > 1)){ throw Error('Too many arguments') }
	if(!shell && opts.last && !opts.multi){ throw Error('--last requires --multi') }
	if(opts.copyOnly && opts.jpeg){ throw Error('Choose either --copy-only or --jpeg') }
	opts.drive = positional[0] || ''
	opts.title = title || positional[1] || ''
	if(!opts.drive){ opts.interactive = 'yes' }
	return opts
}

async function sync(args, options={}){
	const opts = parse(args,options.shell)
	if(!opts){ return }
	let {drive,title,multi,resume,interactive,last} = opts
	const destination = opts.destination || fs.realpathSync('.')
	if(resume){ resume = path.resolve(resume) }
	let shoot = '', receipts = ''
	// An iterator also retains answers supplied together through a pipe.
	const rl = interactive && readline.createInterface({input:process.stdin,output:process.stdout})
	const lines = rl && rl[Symbol.asyncIterator]()
	async function ask(prompt){
		process.stdout.write(prompt)
		const line = await lines.next()
		if(line.done){ throw Error('Input closed before confirmation') }
		return line.value }
	try {
		while(true){
			if(interactive){
				drive = await ask('Card path or mount name ['+drive+']: ') || drive
				if(!drive){ throw Error('A card path is required') }
				if(!shoot){
					title = await ask('Shoot title ['+title+']: ') || title
					if(/^y/i.test(await ask('Multiple cards? [y/N] '))){ multi = 'yes' } } }
			const src = cardPath(drive,opts.base)
			// Each copy runs independently. Carry the expected receipts in this
			// process so an offline shoot cannot be replaced between prompts.
			const result = execFileSync(process.execPath,[path.join(__dirname,'transfer.cjs'),
				src,opts.method,multi,title,resume,shoot,last,interactive,receipts],
				{cwd:destination,encoding:'utf8',stdio:['ignore','pipe','inherit'],windowsHide:true,
					env:process.versions.electron ? {...process.env,ELECTRON_RUN_AS_NODE:'1'} : process.env})
			const split = result.indexOf('\n')
			if(split < 0 || !result.endsWith('\n')){ throw Error('Incomplete card transfer result') }
			receipts = result.slice(0,split)
			shoot = result.slice(split+1,-1)
			console.log('Verified card in '+shoot)
			resume = ''
			if(!multi || last){ break }
			if(!interactive){ return }
			if(!/^y/i.test(await ask('More cards? [y/N] '))){ break }
			drive = '' }
	} finally { if(rl){ rl.close() } }
	if(multi){ finish(shoot,receipts,destination) }
	if(!opts.copyOnly){
		const processArchive = options.processArchive || require('./process-archive.cjs').main
		await processArchive(opts.jpeg ? ['--jpeg',shoot] : multi || last ? ['-c',shoot] : [shoot])
		if(opts.compress){
			const compress = options.compress || require('./compress-archive.cjs').main
			await compress([shoot]) }
		if(options.shell && destination === __dirname){
			const hook = path.resolve(__dirname,'../../../../snapshot.sh')
			if(fs.existsSync(hook)){ execFileSync(hook,[],{stdio:'inherit'}) } } }
	console.log('Card transfer complete: '+shoot)
}

module.exports = {sync}
if(require.main === module){
	const args = process.argv.slice(2)
	const shell = args[0] === '--from-shell'
	if(shell){ args.shift() }
	sync(args,{shell}).catch(err => { console.error(err.message); process.exitCode = 1 })
}
