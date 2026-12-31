// The same helpers travel with an archive drive and the desktop ZIP.
// Resolve them relative to this installation, never the card or working directory.
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const packaged = path.basename(__dirname) === 'app.asar'
const media = path.resolve(__dirname, '../Archive/media')
const scripts = packaged ? path.join(__dirname, 'archive') : path.join(media,'img/my/work')
const tree = packaged ? scripts : media

const help = `Usage: ig archive COMMAND [OPTIONS]

  import [OPTIONS] DRIVE [TITLE]   Copy and verify a card, then process its RAW previews
  resume DIR [OPTIONS] DRIVE [TITLE]
                                   Retry a pending copy from the original card
  verify SHOOT                     Compare unchanged copies with their transfer receipts
  finish SHOOT                     Recheck all cards and close an open multi-card shoot
  process [OPTIONS] SHOOT          Prepare previews and build indexes in a copied shoot
  previews                         Alias for process
  compress [OPTIONS] SHOOT         Compress RAW files on supported filesystems
  exif [--raw|--psd] DIR           Update matching previews using ExifTool
  check [--snapshot] [DIR]         Compare a directory listing, optionally record it

Import options
  --to DIR       Existing archive work directory (default is the current directory)
  --title TITLE  Name the shoot
  --multi        Keep the shoot open for additional cards
  --last         With --multi, add the final card and close the shoot
  --copy-only    Leave the verified card tree unchanged
  --jpeg         Index camera JPEG folders instead of extracting RAW previews
  --interactive  Prompt for the card, title and additional cards
  --compress     Request filesystem compression after processing

Examples
  ig archive import --to ./shoots --copy-only ./card --title Trip
  ig archive process --jpeg "./shoots/- 20261231.001 - Trip"

Verify before processing. Indexes and previews change the copied file tree.
RAW extraction and EXIF updates require ExifTool. Keep a separate backup.`

function index(dir){
	// Give each camera directory its own Viewer model and normal init/update rules.
	// An Electron executable needs Node mode to run the bundled indexer headlessly.
	execFileSync(process.execPath,[path.join(__dirname,'ig.js'),'--no-progress','init',dir],{
		windowsHide:true, stdio:'inherit',
		env:process.versions.electron ? {...process.env, ELECTRON_RUN_AS_NODE:'1'} : process.env,
	})
}

function singlePath(args, command){
	if(args.length !== 1 || !args[0] || /^-[^ ]/.test(args[0])){
		throw Error('Expected exactly one shoot directory for '+command) }
	return path.resolve(args[0])
}

module.exports = async function archive([command, ...args]){
	if(!command || ['-h','--help','help'].includes(command)
			|| args.includes('-h') || args.includes('--help')){
		console.log(help)
		return }
	const processArchive = argv => require(path.join(scripts,'process-archive.cjs'))
		.main(argv,{index, get sharp(){ return require('sharp') }})
	const compress = argv => require(path.join(scripts,'compress-archive.cjs')).main(argv,{requireRoot:true})
	switch(command){
		case 'resume':
			if(!args[0] || args[0].startsWith('-')){ throw Error('Expected a pending directory for resume') }
			args.unshift('--resume')
			// fall through
		case 'import':
			return require(path.join(scripts,'sync-flash.cjs')).sync(args,{processArchive,compress})
		case 'verify':
		case 'finish': {
			const root = singlePath(args,command)
			await require(path.join(scripts,'transfer.cjs'))[command](root)
			console.log((command === 'verify' ? 'Verified card copies' : 'Closed verified shoot')+': '+root)
			return }
		case 'previews':
		case 'process':
			if(!args.length){ throw Error('Expected a shoot directory for process') }
			return processArchive(args)
		case 'compress': return compress(args)
		case 'exif': return require(path.join(scripts,'update-exif.cjs')).main(args,{requireRoot:true})
		case 'check': return require(path.join(tree,'tree.cjs')).main(args)
		default: throw Error('Unknown archive command: '+command+'. Run ig archive --help.')
	}
}
