// Sandboxed, one-way review window. No archive writer or editor actions.
const {ipcRenderer} = require('electron')
ipcRenderer.once('review-photos', (_, photos, start) => {
	const $ = selector => document.querySelector(selector)
	const all = photos.map((_,i) => i)
	const picks = new Set()
	const image = $('img')
	let current = start
	let filtered = false
	let visible = all

	function fit(){
		const rotated = photos[current].angle % 180
		const area = $('main')
		image.style.width = (rotated ? area.clientHeight : area.clientWidth)+'px'
		image.style.height = (rotated ? area.clientWidth : area.clientHeight)+'px'
	}
	function draw(){
		const photo = photos[current]
		const picked = picks.has(current)
		$('#name').textContent = photo.name
		$('output').textContent = (visible.indexOf(current)+1)+' / '+visible.length
		$('#filter').disabled = $('#copy').disabled = !picks.size
		$('#filter').textContent = 'Picks only ('+picks.size+')'
		$('#filter').setAttribute('aria-pressed',String(filtered))
		$('#pick').setAttribute('aria-pressed',String(picked))
		$('#pick').textContent = picked ? 'Picked · Space' : 'Pick · Space'
		$('#prev').disabled = $('#next').disabled = visible.length < 2
		if(image.src !== photo.url){
			$('#missing').hidden = true
			image.hidden = false
			image.src = photo.url }
		image.style.transform = 'rotate('+photo.angle+'deg) scale('+photo.x+','+photo.y+')'
		fit()
	}
	function filter(){
		filtered = filtered && picks.size > 0
		visible = filtered ? all.filter(i => picks.has(i)) : all
		if(!visible.includes(current)){
			current = visible.find(i => i > current) ?? visible[0] }
		draw()
	}
	function move(delta){
		current = visible[(visible.indexOf(current)+delta+visible.length)%visible.length]
		draw()
	}
	image.onerror = () => { image.hidden = true; $('#missing').hidden = false }
	window.addEventListener('resize', fit)
	$('#prev').onclick = () => move(-1)
	$('#next').onclick = () => move(1)
	$('#close').onclick = () => window.close()
	$('#pick').onclick = () => {
		if(picks.has(current)){ picks.delete(current) }
		else { picks.add(current) }
		filter()
	}
	$('#filter').onclick = () => { filtered = !filtered; filter() }
	$('#copy').onclick = async () => {
		// Include the original ordinal to distinguish repeated camera names.
		const list = all.filter(i => picks.has(i)).map(i => (i+1)+'\t'+photos[i].name)
		try {
			await navigator.clipboard.writeText(list.join('\n'))
			$('output').textContent = 'Copied '+list.length+' picks'
		} catch(err){ $('output').textContent = 'Cannot write to the clipboard' }
	}
	window.addEventListener('keydown', event => {
		if(event.altKey || event.ctrlKey || event.metaKey){ return }
		switch(event.key){
			case 'ArrowRight': move(1); break
			case 'ArrowLeft': move(-1); break
			case ' ': if(!event.repeat){ $('#pick').click() }; break
			case 'Escape': window.close(); break
			default: return }
		event.preventDefault()
	})
	draw()
})
