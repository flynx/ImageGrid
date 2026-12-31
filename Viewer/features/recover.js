/**********************************************************************
* 
*
*
**********************************************************************/
((typeof define)[0]=='u'?function(f){module.exports=f(require)}:define)
(function(require){ var module={} // make module AMD/node compatible...
/*********************************************************************/

var actions = require('lib/actions')
var features = require('lib/features')

var core = require('features/core')



/*********************************************************************/

var RecoverActions = actions.Actions({
	config: {
		'recover-load-errors-to-previous-location': true,
	},

	// Load index with recovery...
	//
	// This will:
	// 	- save recovery data (.__recover)
	// 	- load
	// 	- clear recovery data (if load successful)
	//
	// NOTE: for more info on the load protocol see: base.BaseActions.load 
	load: [
		function(data){
			// prepare to recover, just in case...
			this.__recover = (this.__recover !== false 
					&& this.config['recover-load-errors-to-previous-location']) ? 
				this.location
				: false
			return function(){

				// all went well clear the recovery data...
				delete this.__recover } }],

	// Load data and recover on error... 
	//
	// This is the same as .load(..) but will monitor for load errors 
	// and attempt to recover if it fails...
	//
	// This will return a promise that will resolve if load is successful 
	// and fail if load fails, passing the 'recovered' if recovery was
	// successful and the error if not...
	//
	// NOTE: this avoids load loops by attempting to recover only once...
	// NOTE: this is done as a wrapper because we can't catch errors in
	// 		parent actions at this point...
	loadOrRecover: ['- Location/',
		async function(data){
			// A disk reload cannot restore unsaved edits. Snapshot only dirty
			// sessions and only after the new index has passed file validation.
			var snapshot = this.__recover !== false
				&& this.config['recover-load-errors-to-previous-location']
				&& this.changes && this.data && this.json('full')
			try {
				this.load(data)
				return data
			} catch(err){
				var previous = this.__recover
				this.clear()
				if(!snapshot && !(previous && previous.path)){
					delete this.__recover
					throw err }

				try {
					if(snapshot){
						this.__recover = false
						this.load(snapshot)
					} else {
						await this.recover() }
				} catch(recovery){
					throw new AggregateError([err, recovery],
						'Index load and recovery failed: '+ (err.message || err)
						+' / '+ (recovery.message || recovery))
				} finally {
					delete this.__recover }
				// Preserve the existing failure signal for callers, but only
				// after the previous session was actually restored.
				throw 'recovered' } }],

	// Recover from load error...
	//
	// This will:
	//	- get recovery data if present
	//	- load recovery data
	//	- clear recovery data
	//
	// NOTE: if no recovery data present (.__recover) this will do nothing.
	recover: ['- File/Recover from load error',
		function(){
			var l = this.__recover

			// nothing to recover...
			if(!l){
				delete this.__recover
				return }

			// NOTE: this will prevent us from entering
			// 		a recover attempt loop...
			// 		...if the recovery fails we will just
			// 		clear and stop.
			this.__recover = false

			// do the loading...
			return this.loadLocation(l) }],
})

module.Recovery = core.ImageGridFeatures.Feature({
	title: '',
	doc: '',

	tag: 'recover',

	depends: [
		'location',
	],

	actions: RecoverActions,
})



/**********************************************************************
* vim:set ts=4 sw=4 :                               */ return module })
