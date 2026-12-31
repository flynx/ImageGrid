// Browser builds still use index.html. The desktop page supplies only markup
// and styles. All application code lives in Electron's isolated preload world.
const fs = require('node:fs')
const html = fs.readFileSync('index.html','utf8')
const start = html.indexOf('<!-- Scripts -->')
const end = html.indexOf('</head>')
if(start < 0 || end < start){ throw Error('Cannot locate browser bootstrap') }
// ig-object constructs named classes dynamically. Allow string compilation,
// but no script sources, inline elements or event-handler attributes.
const csp = "default-src 'none'; script-src 'unsafe-eval'; script-src-elem 'none'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' file: blob: data:; media-src 'self' file: blob:; base-uri 'none'; form-action 'none'"
const page = (html.slice(0,start)+html.slice(end)).replace('<meta charset="utf-8" />',
	'<meta charset="utf-8" />\n<meta http-equiv="Content-Security-Policy" content="'+csp+'" />')
if(/<script\b/i.test(page)){ throw Error('Unexpected script on the desktop page') }
fs.writeFileSync('desktop.html',page)
