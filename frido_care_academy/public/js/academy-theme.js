// Frido Care Academy: small runtime touches on the Frappe LMS app.
;(function () {
	document.documentElement.classList.add('frido-academy')

	// Keep the browser tab title branded
	const brand = 'Frido Care Academy'
	const fix = () => {
		if (document.title && /Frappe Learning|Learning$/.test(document.title)) {
			document.title = document.title.replace(/Frappe Learning|Learning$/, brand)
		}
	}
	new MutationObserver(fix).observe(document.querySelector('title') || document.head, {
		childList: true,
		subtree: true,
	})
	fix()
})()
