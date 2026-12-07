/* Frido Care Academy · HO Control Room
   Vanilla JS, no build step. Talks to frido_care_academy.api.* */
;(() => {
	'use strict'

	// ------------------------------------------------------------------ utils
	const $ = (s, el = document) => el.querySelector(s)
	const $$ = (s, el = document) => [...el.querySelectorAll(s)]
	const esc = (v) =>
		String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
	const h = (html) => {
		const t = document.createElement('template')
		t.innerHTML = html.trim()
		return t.content.firstElementChild
	}
	const pad = (n) => String(n).padStart(2, '0')
	const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
	const parseIso = (s) => {
		const [y, m, d] = s.split('-').map(Number)
		return new Date(y, m - 1, d)
	}
	const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
	const fmtDate = (v) => {
		if (!v) return '—'
		const d = typeof v === 'string' ? new Date(v.replace(' ', 'T')) : v
		if (isNaN(d)) return esc(v)
		return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
	}
	const fmtAgo = (v) => {
		if (!v) return '<span style="color:var(--muted)">Never</span>'
		const d = new Date(String(v).replace(' ', 'T'))
		const days = Math.floor((Date.now() - d) / 864e5)
		if (days <= 0) return 'Today'
		if (days === 1) return 'Yesterday'
		if (days < 30) return `${days}d ago`
		return fmtDate(v)
	}
	const num = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('en-IN'))
	const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`)
	const bar = (v) => {
		const p = Math.max(0, Math.min(100, Math.round(v || 0)))
		return `<span class="bar ${p >= 100 ? 'full' : ''}"><i style="width:${p}%"></i></span>${p}%`
	}
	const badge = (t, c = '') => `<span class="b ${c}">${esc(t)}</span>`

	function toast(msg, err = false) {
		const t = $('#toast')
		t.textContent = msg
		t.className = 'toast on' + (err ? ' err' : '')
		clearTimeout(t._t)
		t._t = setTimeout(() => (t.className = 'toast'), 3200)
	}

	async function api(method, args = {}, httpGet = false) {
		const url = `/api/method/frido_care_academy.api.${method}`
		const opts = {
			method: httpGet ? 'GET' : 'POST',
			headers: { Accept: 'application/json', 'X-Frappe-CSRF-Token': window.csrf_token },
		}
		let full = url
		if (httpGet) full += '?' + new URLSearchParams(Object.entries(args).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v ?? '']))
		else {
			opts.headers['Content-Type'] = 'application/json'
			opts.body = JSON.stringify(args)
		}
		const r = await fetch(full, opts)
		const d = await r.json().catch(() => ({}))
		if (!r.ok) {
			let m = 'Something went wrong'
			try {
				m = JSON.parse(JSON.parse(d._server_messages)[0]).message
			} catch (_) {
				if (d.exc_type === 'PermissionError') m = 'Not permitted'
				if (r.status === 403 || r.status === 401) m = 'Session expired, please log in again'
			}
			m = String(m).replace(/<[^>]+>/g, '')
			toast(m, true)
			throw new Error(m)
		}
		return d.message
	}

	function downloadCSV(name, columns, rows) {
		const cell = (v) => {
			const s = String(v ?? '').replace(/<[^>]+>/g, '')
			return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
		}
		const lines = [columns.map((c) => cell(c.label)).join(',')]
		rows.forEach((r) => lines.push(columns.map((c) => cell(c.csv ? c.csv(r) : r[c.key])).join(',')))
		const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
		const a = document.createElement('a')
		a.href = URL.createObjectURL(blob)
		a.download = `${name}-${iso(new Date())}.csv`
		a.click()
		URL.revokeObjectURL(a.href)
	}

	// ----------------------------------------------------------- data table
	/* columns: {key, label, num, html(row), csv(row), sortVal(row)} */
	function DataTable(opts) {
		const s = { q: '', sort: opts.defaultSort || null, dir: opts.defaultDir || 'asc', sel: new Set(), filters: {} }
		const el = h(`<div class="card"></div>`)
		const tb = h(`<div class="toolbar">
			<input type="search" placeholder="${esc(opts.searchPlaceholder || 'Search')}">
			<span class="flt"></span>
			<span class="sp"></span>
			<span class="bulk"></span>
			<button class="btn exp" title="Export CSV"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/></svg>Export CSV</button>
		</div>`)
		el.append(tb)
		const wrap = h(`<div class="tbl-wrap"></div>`)
		el.append(wrap)
		;(opts.filters || []).forEach((f) => {
			const sel = h(`<select><option value="">${esc(f.label)}: All</option>${f.options
				.map((o) => `<option value="${esc(o.value ?? o)}">${esc(o.label ?? o)}</option>`)
				.join('')}</select>`)
			sel.onchange = () => {
				s.filters[f.key] = sel.value
				render()
			}
			$('.flt', tb).append(sel)
		})
		$('input', tb).oninput = (e) => {
			s.q = e.target.value.toLowerCase()
			render()
		}
		$('.exp', tb).onclick = () => downloadCSV(opts.exportName || 'export', opts.columns, filtered())

		const val = (c, r) => (c.sortVal ? c.sortVal(r) : r[c.key])
		function filtered() {
			let rows = opts.rows.filter((r) => {
				for (const [k, v] of Object.entries(s.filters)) if (v && String(r[k] ?? '') !== v) return false
				if (!s.q) return true
				return (opts.searchKeys || opts.columns.map((c) => c.key)).some((k) => String(r[k] ?? '').toLowerCase().includes(s.q))
			})
			if (s.sort) {
				const c = opts.columns.find((c) => c.key === s.sort)
				rows = [...rows].sort((a, b) => {
					let x = val(c, a), y = val(c, b)
					if (x === null || x === undefined || x === '') return 1
					if (y === null || y === undefined || y === '') return -1
					if (typeof x === 'number' || (!isNaN(x) && !isNaN(y) && x !== '' && y !== '')) {
						x = Number(x); y = Number(y)
					} else {
						x = String(x).toLowerCase(); y = String(y).toLowerCase()
					}
					return (x < y ? -1 : x > y ? 1 : 0) * (s.dir === 'asc' ? 1 : -1)
				})
			}
			return rows
		}
		function renderBulk() {
			const b = $('.bulk', tb)
			b.innerHTML = ''
			if (!opts.bulk || !s.sel.size) return
			b.append(h(`<span style="font-weight:600;margin-right:6px">${s.sel.size} selected</span>`))
			opts.bulk.forEach((a) => {
				const btn = h(`<button class="btn ${a.cls || ''}">${esc(a.label)}</button>`)
				btn.onclick = () => a.run([...s.sel], () => { s.sel.clear(); render() })
				b.append(btn)
			})
		}
		function render() {
			const rows = filtered()
			$('.sp', tb).textContent = `${rows.length.toLocaleString('en-IN')} ${rows.length === 1 ? 'row' : 'rows'}`
			if (!rows.length) {
				wrap.innerHTML = `<div class="empty">${esc(opts.emptyText || 'Nothing here yet')}</div>`
				renderBulk()
				return
			}
			const sel = !!opts.bulk
			const t = h(`<table><thead><tr>${sel ? '<th style="width:30px"><input type="checkbox" class="cb all"></th>' : ''}${opts.columns
				.map((c) => `<th data-k="${c.key}" class="${c.num ? 'num ' : ''}${s.sort === c.key ? 'sorted' : ''}">${esc(c.label)}<span class="ar">${s.sort === c.key ? (s.dir === 'asc' ? '▲' : '▼') : '↕'}</span></th>`)
				.join('')}</tr></thead><tbody></tbody></table>`)
			const body = $('tbody', t)
			const key = opts.rowKey || 'name'
			rows.slice(0, 2000).forEach((r) => {
				const tr = h(`<tr class="${s.sel.has(r[key]) ? 'sel' : ''}">${sel ? `<td><input type="checkbox" class="cb" ${s.sel.has(r[key]) ? 'checked' : ''}></td>` : ''}${opts.columns
					.map((c) => `<td class="${c.num ? 'num' : ''}">${c.html ? c.html(r) : esc(r[c.key] ?? '—')}</td>`)
					.join('')}</tr>`)
				if (sel) {
					const cb = $('.cb', tr)
					cb.onclick = (e) => {
						e.stopPropagation()
						cb.checked ? s.sel.add(r[key]) : s.sel.delete(r[key])
						tr.classList.toggle('sel', cb.checked)
						renderBulk()
					}
				}
				tr.onclick = () => opts.onRow && opts.onRow(r)
				body.append(tr)
			})
			$$('th[data-k]', t).forEach((th) => (th.onclick = () => {
				const k = th.dataset.k
				s.dir = s.sort === k && s.dir === 'asc' ? 'desc' : 'asc'
				s.sort = k
				render()
			}))
			const all = $('.all', t)
			if (all) all.onclick = () => {
				rows.forEach((r) => (all.checked ? s.sel.add(r[key]) : s.sel.delete(r[key])))
				render()
			}
			wrap.innerHTML = ''
			wrap.append(t)
			renderBulk()
		}
		render()
		el.refresh = (rows) => { opts.rows = rows; render() }
		return el
	}

	// ---------------------------------------------------- date range picker
	const DR = (() => {
		const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()) }
		const fyStart = (d) => new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1) // Indian FY: April
		const qStart = (d) => { const fy = fyStart(d); const m = (d.getMonth() - 3 + 12) % 12; return new Date(fy.getFullYear(), 3 + Math.floor(m / 3) * 3, 1) }
		const wkStart = (d) => addDays(d, -((d.getDay() + 6) % 7)) // Monday
		const presets = () => {
			const t = today()
			const fy = fyStart(t)
			const quarters = []
			for (let i = 0; i < 4; i++) {
				const s = new Date(fy.getFullYear(), 3 + i * 3, 1)
				if (s > t) break
				quarters.push({ label: `Q${i + 1} FY${String(fy.getFullYear() + 1).slice(2)}`, from: s, to: addDays(new Date(s.getFullYear(), s.getMonth() + 3, 1), -1) })
			}
			const pfy = new Date(fy.getFullYear() - 1, 3, 1)
			for (let i = 0; i < 4; i++) {
				const s = new Date(pfy.getFullYear(), 3 + i * 3, 1)
				quarters.push({ label: `Q${i + 1} FY${String(pfy.getFullYear() + 1).slice(2)}`, from: s, to: addDays(new Date(s.getFullYear(), s.getMonth() + 3, 1), -1) })
			}
			return [
				{ label: 'Today', from: t, to: t },
				{ label: 'Yesterday', from: addDays(t, -1), to: addDays(t, -1) },
				{ label: 'Last', sub: [
					{ label: 'Last 7 days', from: addDays(t, -6), to: t },
					{ label: 'Last 30 days', from: addDays(t, -29), to: t },
					{ label: 'Last 90 days', from: addDays(t, -89), to: t },
					{ label: 'Last 12 months', from: new Date(t.getFullYear() - 1, t.getMonth(), t.getDate() + 1), to: t },
				] },
				{ label: 'Period to date', sub: [
					{ label: 'Week to date', from: wkStart(t), to: t },
					{ label: 'Month to date', from: new Date(t.getFullYear(), t.getMonth(), 1), to: t },
					{ label: 'Quarter to date', from: qStart(t), to: t },
					{ label: 'Year to date (FY)', from: fy, to: t },
				] },
				{ label: 'Quarters', sub: quarters.map((q) => ({ ...q, to: q.to > t ? t : q.to })) },
			]
		}
		const state = { from: addDays(today(), -29), to: today(), label: 'Last 30 days' }
		let draft = null, view = null, listeners = []
		const box = () => $('#drp')
		const labelOf = (s) => (s.label ? s.label : `${fmtDate(s.from)} – ${fmtDate(s.to)}`)

		function month(y, m, side) {
			const first = new Date(y, m, 1)
			const days = new Date(y, m + 1, 0).getDate()
			const lead = (first.getDay() + 6) % 7
			const t = today()
			let cells = ''
			for (let i = 0; i < lead; i++) cells += '<td></td>'
			for (let d = 1; d <= days; d++) {
				const dt = new Date(y, m, d)
				let c = ''
				if (draft.from && +dt === +draft.from) c = 'st'
				else if (draft.to && +dt === +draft.to) c = 'en'
				else if (draft.from && draft.to && dt > draft.from && dt < draft.to) c = 'in'
				if (dt > t) c += ' fu'
				cells += `<td class="${c}"><span data-d="${iso(dt)}">${d}</span></td>`
				if ((lead + d) % 7 === 0 && d !== days) cells += '</tr><tr>'
			}
			return `<div class="cal"><div class="mh">
				<button data-nav="-1" class="${side === 'l' ? '' : 'ghost'}">‹</button>
				<span>${MONTHS[m]} ${y}</span>
				<button data-nav="1" class="${side === 'r' ? '' : 'ghost'}">›</button></div>
				<table><thead><tr>${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody><tr>${cells}</tr></tbody></table></div>`
		}
		function paint() {
			const b = box()
			const ps = presets()
			const qhtml = ps.map((p, i) => p.sub
				? `<div class="q">${p.label} <span>›</span><div class="sub">${p.sub.map((s, j) => `<div class="q ${draft.label === s.label ? 'on' : ''}" data-p="${i}.${j}">${s.label}</div>`).join('')}</div></div>`
				: `<div class="q ${draft.label === p.label ? 'on' : ''}" data-p="${i}">${p.label}</div>`).join('')
			const l = view, r = new Date(view.getFullYear(), view.getMonth() + 1, 1)
			b.innerHTML = `<div class="qs">${qhtml}</div><div class="pane">
				<div class="ins"><input type="date" class="fi" value="${draft.from ? iso(draft.from) : ''}"> <span>→</span> <input type="date" class="ti" value="${draft.to ? iso(draft.to) : ''}"></div>
				<div class="cals">${month(l.getFullYear(), l.getMonth(), 'l')}${month(r.getFullYear(), r.getMonth(), 'r')}</div>
				<div class="ft"><button class="btn cancel">Cancel</button><button class="btn dark apply">Apply</button></div></div>`
			$$('[data-p]', b).forEach((q) => (q.onclick = (e) => {
				e.stopPropagation()
				const [i, j] = q.dataset.p.split('.').map(Number)
				const p = j === undefined ? ps[i] : ps[i].sub[j]
				draft = { from: p.from, to: p.to, label: p.label }
				view = new Date(p.to.getFullYear(), p.to.getMonth() - 1, 1)
				paint()
			}))
			$$('[data-nav]', b).forEach((n) => (n.onclick = (e) => { e.stopPropagation(); view = new Date(view.getFullYear(), view.getMonth() + Number(n.dataset.nav), 1); paint() }))
			$$('[data-d]', b).forEach((c) => (c.onclick = (e) => {
				e.stopPropagation()
				const d = parseIso(c.dataset.d)
				if (!draft.from || draft.to) draft = { from: d, to: null, label: null }
				else if (d < draft.from) draft = { from: d, to: draft.from, label: null }
				else draft = { from: draft.from, to: d, label: null }
				paint()
			}))
			$('.fi', b).onchange = (e) => { if (e.target.value) { draft.from = parseIso(e.target.value); draft.label = null; paint() } }
			$('.ti', b).onchange = (e) => { if (e.target.value) { draft.to = parseIso(e.target.value); draft.label = null; paint() } }
			$('.cancel', b).onclick = close
			$('.apply', b).onclick = () => {
				if (!draft.from) return
				Object.assign(state, { from: draft.from, to: draft.to || draft.from, label: draft.label })
				close()
				$$('.drp-btn span').forEach((s) => (s.textContent = labelOf(state)))
				listeners.forEach((f) => f())
			}
		}
		function open(anchor) {
			draft = { ...state }
			view = new Date(state.to.getFullYear(), state.to.getMonth() - 1, 1)
			paint()
			const b = box(), r = anchor.getBoundingClientRect()
			b.classList.add('on')
			const w = b.offsetWidth
			b.style.top = `${r.bottom + window.scrollY + 6}px`
			b.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - w - 12))}px`
		}
		function close() { box().classList.remove('on') }
		document.addEventListener('click', (e) => {
			if (!box().contains(e.target) && !e.target.closest('.drp-btn')) close()
		})
		return {
			button() {
				const b = h(`<button class="drp-btn"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg><span>${esc(labelOf(state))}</span></button>`)
				b.onclick = (e) => { e.stopPropagation(); box().classList.contains('on') ? close() : open(b) }
				return b
			},
			args: () => ({ from_date: iso(state.from), to_date: iso(state.to) }),
			onChange(f) { listeners = [f] },
		}
	})()

	// ------------------------------------------------------------- drawer
	function drawer(title, bodyHtml, footer = []) {
		const d = $('#drawer')
		d.innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button class="icon-btn x" style="color:var(--text)">✕</button></div><div class="db">${bodyHtml}</div><div class="df"></div>`
		footer.forEach((f) => {
			const b = h(`<button class="btn ${f.cls || ''}">${esc(f.label)}</button>`)
			b.onclick = () => f.run(b)
			$('.df', d).append(b)
		})
		if (!footer.length) $('.df', d).remove()
		$('.x', d).onclick = closeDrawer
		d.classList.add('on')
		$('#scrim').classList.add('on')
		return d
	}
	function closeDrawer() {
		$('#drawer').classList.remove('on')
		$('#scrim').classList.remove('on')
	}
	$('#scrim').onclick = closeDrawer

	// --------------------------------------------------------------- state
	let LK = { regions: [], designations: [], courses: [], managers: [] }
	const loadLookups = async () => (LK = await api('meta.lookups', {}, true))

	// ---------------------------------------------------------------- nav
	const I = {
		home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
		users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 20c0-3-2-5-5-5"/>',
		upload: '<path d="M12 21V9m0 0-4 4m4-4 4 4M4 7V4h16v3"/>',
		book: '<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M4 16a4 4 0 0 1 4-4h10"/>',
		target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
		map: '<path d="m9 4-6 3v13l6-3 6 3 6-3V4l-6 3z"/><path d="M9 4v13M15 7v13"/>',
		chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
		alert: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>',
		quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01"/>',
		log: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
		ext: '<path d="M14 4h6v6M20 4l-9 9M19 14v6H4V5h6"/>',
	}
	const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`
	const NAV = [
		{ grp: null, items: [{ r: 'overview', l: 'Overview', i: 'home' }] },
		{ grp: 'People', items: [{ r: 'users', l: 'Users', i: 'users' }, { r: 'imports', l: 'Bulk import', i: 'upload' }, { r: 'regions', l: 'Regions', i: 'map' }] },
		{ grp: 'Learning', items: [{ r: 'courses', l: 'Courses', i: 'book' }, { r: 'assignments', l: 'Assignments', i: 'target' }, { href: '/lms/courses', l: 'Course builder', i: 'ext' }] },
		{ grp: 'Reports', items: [
			{ r: 'reports/learners', l: 'By learner', i: 'chart' },
			{ r: 'reports/courses', l: 'By course', i: 'chart' },
			{ r: 'reports/regions', l: 'By region', i: 'chart' },
			{ r: 'reports/overdue', l: 'Overdue', i: 'alert' },
			{ r: 'reports/quiz', l: 'Quiz items', i: 'quiz' },
		] },
		{ grp: 'Admin', items: [{ r: 'audit', l: 'Activity log', i: 'log' }] },
	]
	function renderNav(active) {
		$('#nav').innerHTML = NAV.map((g) => `${g.grp ? `<div class="grp">${g.grp}</div>` : ''}${g.items
			.map((it) => it.href
				? `<a href="${it.href}" target="_blank">${svg(it.i)}${it.l}</a>`
				: `<a href="#/${it.r}" class="${active === it.r ? 'on' : ''}">${svg(it.i)}${it.l}</a>`)
			.join('')}`).join('')
	}

	// --------------------------------------------------------------- pages
	const app = () => $('#app')
	function pageHead(title, actions = [], withDates = false) {
		const ph = h(`<div class="ph"><h1>${esc(title)}</h1></div>`)
		if (withDates) ph.append(DR.button())
		actions.forEach((a) => {
			const b = h(`<button class="btn ${a.cls || ''}">${a.icon ? svg(a.icon) : ''}${esc(a.label)}</button>`)
			b.onclick = a.run
			ph.append(b)
		})
		return ph
	}

	// ---- Overview
	async function pageOverview() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Overview', [{ label: 'Add user', cls: 'primary', run: () => userForm() }], true))
		const body = h('<div><div class="empty">Loading…</div></div>')
		root.append(body)
		const load = async () => {
			const d = await api('reports.overview', DR.args(), true)
			const kpi = (l, v, s, tip, warn) => `<div class="kpi ${warn ? 'warn' : ''}"><div class="l">${l} <span class="tip" title="${esc(tip)}">i</span></div><div class="v">${v}</div><div class="s">${s}</div></div>`
			body.innerHTML = `<div class="kpis">
				${kpi('Active learners', num(d.active_learners), `${num(d.never_logged_in)} never logged in`, 'Enabled learners and trainers')}
				${kpi('Logged in', num(d.logged_in), 'in period', 'Learners whose last login falls in the period')}
				${kpi('Completions', num(d.completions), 'courses finished', 'Course enrolments reaching 100% in the period')}
				${kpi('Avg quiz score', d.avg_quiz ? d.avg_quiz + '%' : '—', 'in period', 'Average of all quiz attempts in the period')}
				${kpi('Overdue', num(d.overdue), 'mandatory, past due', 'Learners not done with a mandatory course past its due date', d.overdue > 0)}
			</div>
			<div class="grid2">
				<div class="card"><div class="hd"><h3>Completions over time</h3></div><div class="bd">${columnChart(d.completions_by_day)}</div></div>
				<div class="card"><div class="hd"><h3>Course funnel</h3></div><div class="bd funnel">${funnel(d.funnel)}</div></div>
			</div>
			<div class="card"><div class="hd"><h3>Completion by region</h3><a href="#/reports/regions" style="margin-left:auto">View report</a></div><div class="bd">${
				d.by_region.length ? d.by_region.map((r) => `<div class="hbar"><span>${esc(r.region)}</span><div class="t"><i style="width:${r.completion_pct || 0}%"></i></div><b>${pct(r.completion_pct || 0)}</b></div>`).join('') : '<div class="empty">No learners yet</div>'
			}</div></div>`
		}
		DR.onChange(load)
		await load()
	}
	function columnChart(rows) {
		if (!rows.length) return '<div class="empty">No completions in this period</div>'
		const max = Math.max(...rows.map((r) => r.n), 1)
		const W = 640, H = 180, bw = Math.max(4, Math.min(28, (W - 20) / rows.length - 4))
		const bars = rows.map((r, i) => {
			const bh = (r.n / max) * (H - 30)
			const x = 10 + i * ((W - 20) / rows.length)
			return `<g><rect x="${x}" y="${H - 20 - bh}" width="${bw}" height="${bh}" rx="3" fill="#307FE2"><title>${fmtDate(r.day)}: ${r.n}</title></rect></g>`
		}).join('')
		return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}<line x1="0" x2="${W}" y1="${H - 20}" y2="${H - 20}" stroke="var(--line)"/><text x="10" y="${H - 4}" font-size="11" fill="var(--muted)">${fmtDate(rows[0].day)}</text><text x="${W - 10}" y="${H - 4}" font-size="11" fill="var(--muted)" text-anchor="end">${fmtDate(rows[rows.length - 1].day)}</text></svg>`
	}
	function funnel(f) {
		const max = Math.max(f.enrolled || 0, 1)
		return [['Enrolled', f.enrolled], ['Started', f.started], ['Completed', f.completed]]
			.map(([l, v]) => `<div class="st"><span style="width:80px;color:var(--muted)">${l}</span><div class="t" style="width:${Math.max(8, ((v || 0) / max) * 100)}%">${num(v || 0)}</div></div>`)
			.join('')
	}

	// ---- Users
	async function pageUsers() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Users', [
			{ label: 'Bulk import', icon: 'upload', run: () => (location.hash = '#/imports') },
			{ label: 'Add user', cls: 'primary', run: () => userForm() },
		]))
		const rows = await api('users.list_users', {}, true)
		const typeB = { Learner: '', Trainer: 'bl', 'HO Admin': 'y' }
		const t = DataTable({
			rows,
			rowKey: 'user',
			exportName: 'academy-users',
			searchPlaceholder: 'Search name, code, mobile, area',
			searchKeys: ['full_name', 'employee_code', 'mobile_no', 'area', 'designation', 'distributor_name'],
			defaultSort: 'full_name',
			filters: [
				{ key: 'region', label: 'Region', options: LK.regions.map((r) => r.name) },
				{ key: 'user_type', label: 'Type', options: ['Learner', 'Trainer', 'HO Admin'] },
				{ key: 'status', label: 'Status', options: ['Active', 'Inactive', 'Temp password'] },
			],
			columns: [
				{ key: 'employee_code', label: 'Code', html: (r) => `<b>${esc(r.employee_code)}</b>` },
				{ key: 'full_name', label: 'Name' },
				{ key: 'user_type', label: 'Type', html: (r) => badge(r.user_type || 'Learner', typeB[r.user_type]) },
				{ key: 'region', label: 'Region' },
				{ key: 'area', label: 'Area' },
				{ key: 'designation', label: 'Designation' },
				{ key: 'manager', label: 'Manager' },
				{ key: 'status', label: 'Status', html: (r) => badge(r.status, r.status === 'Active' ? 'g' : r.status === 'Inactive' ? 'r' : 'y') },
				{ key: 'last_login', label: 'Last login', html: (r) => fmtAgo(r.last_login), csv: (r) => r.last_login || '' },
				{ key: 'enrolled', label: 'Courses', num: true },
				{ key: 'avg_progress', label: 'Progress', html: (r) => bar(r.avg_progress), csv: (r) => r.avg_progress ?? 0 },
			],
			onRow: (r) => userDetail(r.user),
			bulk: [
				{ label: 'Assign course', run: (users, done) => bulkAssign(users, done) },
				{ label: 'Change region', run: (users, done) => bulkRegion(users, done) },
				{ label: 'Deactivate', cls: 'danger', run: async (users, done) => {
					if (!confirm(`Deactivate ${users.length} users? They won't be able to log in.`)) return
					await api('users.bulk_action', { users, action: 'deactivate' })
					toast(`${users.length} users deactivated`); done(); pageUsers()
				} },
			],
		})
		rows.forEach((r) => (r.status = !r.enabled ? 'Inactive' : r.must_change_password ? 'Temp password' : 'Active'))
		t.refresh(rows)
		root.append(t)
	}

	function bulkAssign(users, done) {
		drawer(`Assign a course to ${users.length} users`, `<div class="form"><div class="full"><label>Course</label><select id="ba-course">${LK.courses.filter((c) => c.published).map((c) => `<option value="${esc(c.name)}">${esc(c.title)}</option>`).join('')}</select></div></div>`, [
			{ label: 'Cancel', run: closeDrawer },
			{ label: 'Assign', cls: 'primary', run: async () => {
				await api('users.bulk_action', { users, action: 'assign_course', value: $('#ba-course').value })
				toast('Course assigned'); closeDrawer(); done()
			} },
		])
	}
	function bulkRegion(users, done) {
		drawer(`Change region for ${users.length} users`, `<div class="form"><div class="full"><label>Region</label><select id="br-region">${LK.regions.map((r) => `<option>${esc(r.name)}</option>`).join('')}</select></div></div>`, [
			{ label: 'Cancel', run: closeDrawer },
			{ label: 'Save', cls: 'primary', run: async () => {
				await api('users.bulk_action', { users, action: 'region', value: $('#br-region').value })
				toast('Region updated'); closeDrawer(); done(); pageUsers()
			} },
		])
	}

	function userForm(u = null) {
		const types = window.ACADEMY.isSuper ? ['Learner', 'Trainer', 'HO Admin'] : ['Learner', 'Trainer']
		const opt = (arr, v) => arr.map((o) => `<option ${String(o.value ?? o) === String(v ?? '') ? 'selected' : ''} value="${esc(o.value ?? o)}">${esc(o.label ?? o)}</option>`).join('')
		const d = drawer(u ? `Edit ${u.full_name}` : 'Add user', `<div class="form">
			<div><label>Employee code *</label><input id="f-code" value="${esc(u?.employee_code || '')}" ${u ? 'disabled' : ''} style="text-transform:uppercase"></div>
			<div><label>Full name *</label><input id="f-name" value="${esc(u?.full_name || '')}"></div>
			<div><label>Type *</label><select id="f-type">${opt(types, u?.user_type || 'Learner')}</select></div>
			<div><label>Mobile</label><input id="f-mobile" value="${esc(u?.mobile_no || '')}" inputmode="tel"></div>
			<div><label>Region</label><select id="f-region"><option value=""></option>${opt(LK.regions.map((r) => r.name), u?.region)}</select></div>
			<div><label>Area / city</label><input id="f-area" value="${esc(u?.area || '')}"></div>
			<div><label>Designation</label><input id="f-desig" list="dl-desig" value="${esc(u?.designation || '')}"><datalist id="dl-desig">${LK.designations.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
			<div><label>Reporting manager</label><select id="f-mgr"><option value=""></option>${opt(LK.managers.map((m) => ({ value: m.employee_code, label: `${m.full_name} (${m.employee_code})` })), u?.manager_code)}</select></div>
			<div class="full"><label>Distributor / partner</label><input id="f-dist" value="${esc(u?.distributor_name || '')}"></div>
			${u ? '' : '<div class="full" style="color:var(--muted)">A temporary password is created. The user must change it at first login.</div>'}
		</div><div id="f-out"></div>`, [
			{ label: 'Cancel', run: closeDrawer },
			{ label: u ? 'Save' : 'Create user', cls: 'primary', run: async (btn) => {
				const data = {
					employee_code: $('#f-code').value.trim(),
					full_name: $('#f-name').value.trim(),
					academy_user_type: $('#f-type').value,
					mobile_no: $('#f-mobile').value.trim(),
					academy_region: $('#f-region').value,
					academy_area: $('#f-area').value.trim(),
					academy_designation: $('#f-desig').value.trim(),
					manager_code: $('#f-mgr').value,
					distributor_name: $('#f-dist').value.trim(),
				}
				if (!data.employee_code || !data.full_name) return toast('Employee code and name are required', true)
				btn.disabled = true
				try {
					const res = u ? await api('users.update_user', { user: u.user, data }) : await api('users.create_user', { data })
					await loadLookups()
					if (res.password) showPassword(res.employee_code, data.full_name, res.password)
					else { toast('Saved'); closeDrawer() }
					route()
				} finally { btn.disabled = false }
			} },
		])
		return d
	}

	function showPassword(code, name, pw) {
		const msg = `Frido Care Academy login\nURL: ${location.origin}/login\nEmployee code: ${code}\nTemporary password: ${pw}\nYou'll be asked to set your own password.`
		drawer('Login details', `<p>Share these with <b>${esc(name)}</b> privately (not in a group).</p>
			<div class="pw-box"><div style="color:var(--muted);font-size:12px">Employee code</div><code>${esc(code)}</code>
			<div style="color:var(--muted);font-size:12px;margin-top:10px">Temporary password</div><code>${esc(pw)}</code></div>
			<p style="color:var(--muted)">This password is shown only once.</p>`, [
			{ label: 'Copy message', run: async () => { await navigator.clipboard.writeText(msg); toast('Copied') } },
			{ label: 'Done', cls: 'primary', run: closeDrawer },
		])
	}

	async function userDetail(user) {
		const u = await api('users.get_user', { user }, true)
		const mgr = LK.managers.find((m) => m.name === u.manager)
		u.manager_code = mgr?.employee_code
		const isAdmin = u.user_type === 'HO Admin'
		const canEdit = window.ACADEMY.isSuper || !isAdmin
		const d = drawer(u.full_name, `
			<div style="display:flex;gap:6px;margin-bottom:14px">${badge(u.user_type || 'Learner', 'bl')}${u.enabled ? badge('Active', 'g') : badge('Inactive', 'r')}${u.must_change_password ? badge('Temp password', 'y') : ''}</div>
			<dl class="kv">
				<dt>Employee code</dt><dd>${esc(u.employee_code)}</dd>
				<dt>Mobile</dt><dd>${esc(u.mobile_no || '—')}</dd>
				<dt>Region · Area</dt><dd>${esc(u.region || '—')} · ${esc(u.area || '—')}</dd>
				<dt>Designation</dt><dd>${esc(u.designation || '—')}</dd>
				<dt>Manager</dt><dd>${esc(mgr ? mgr.full_name : '—')}</dd>
				<dt>Distributor</dt><dd>${esc(u.distributor_name || '—')}</dd>
				<dt>Last login</dt><dd>${fmtAgo(u.last_login)}</dd>
				<dt>Added</dt><dd>${fmtDate(u.creation)}</dd>
			</dl>
			<div class="sec">Courses (${u.enrollments.length})</div>
			${u.enrollments.length ? `<table><thead><tr><th>Course</th><th>Progress</th><th>Last activity</th></tr></thead><tbody>${u.enrollments.map((e) => `<tr><td>${esc(e.title)}</td><td>${bar(e.progress)}</td><td>${fmtAgo(e.last_activity)}</td></tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted)">Not enrolled in any course</div>'}
			<div class="sec">Quiz attempts</div>
			${u.quizzes.length ? `<table><thead><tr><th>Quiz</th><th class="num">Score</th><th>Date</th></tr></thead><tbody>${u.quizzes.map((q) => `<tr><td>${esc(q.quiz_title)}</td><td class="num">${q.percentage >= q.passing_percentage ? badge(q.percentage + '%', 'g') : badge(q.percentage + '%', 'r')}</td><td>${fmtDate(q.creation)}</td></tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted)">No attempts yet</div>'}
			<div class="sec">Certificates</div>
			${u.certificates.length ? u.certificates.map((c) => `<div>🎓 ${esc(c.course_title)} · ${fmtDate(c.issue_date)}</div>`).join('') : '<div style="color:var(--muted)">None yet</div>'}
			<div class="sec">Activity</div>
			${u.audit.length ? u.audit.map((a) => `<div style="color:var(--muted)">${fmtDate(a.creation)} · ${esc(a.action)} by ${esc(a.actor)}</div>`).join('') : '<div style="color:var(--muted)">No admin changes</div>'}
		`, canEdit ? [
			{ label: u.enabled ? 'Deactivate' : 'Activate', cls: u.enabled ? 'danger' : '', run: async () => {
				if (u.enabled && !confirm(`Deactivate ${u.full_name}? They will be logged out.`)) return
				await api('users.set_active', { user, active: u.enabled ? 0 : 1 })
				toast(u.enabled ? 'Deactivated' : 'Activated'); closeDrawer(); route()
			} },
			{ label: 'Reset password', run: async () => {
				if (!confirm(`Reset password for ${u.full_name}? Their current password stops working.`)) return
				const r = await api('users.reset_password', { user })
				showPassword(r.employee_code, u.full_name, r.password); route()
			} },
			{ label: 'Edit', cls: 'primary', run: () => userForm(u) },
		] : [])
		return d
	}

	// ---- Imports
	async function pageImports() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Bulk import', [{ label: 'Download template', run: () => {
			downloadCSV('academy-users-template', ['employee_code', 'full_name', 'mobile_no', 'email', 'user_type', 'region', 'area', 'designation', 'manager_code', 'distributor_name'].map((k) => ({ key: k, label: k })),
				[{ employee_code: 'GT1001', full_name: 'Ramesh Patil', mobile_no: '9800000001', email: '', user_type: 'Learner', region: LK.regions[0]?.name || 'West', area: 'Pune', designation: 'Sales Executive', manager_code: 'ASM101', distributor_name: 'Shree Distributors' }])
		} }]))
		const wiz = h(`<div>
			<div class="steps"><div class="on" data-s="1">1. Upload CSV</div><div data-s="2">2. Check</div><div data-s="3">3. Import</div><div data-s="4">4. Share logins</div></div>
			<div class="card"><div class="bd" id="wiz"></div></div></div>`)
		root.append(wiz)
		const step = (n) => $$('.steps div', wiz).forEach((s) => { const i = Number(s.dataset.s); s.className = i === n ? 'on' : i < n ? 'done' : '' })
		const W = $('#wiz', wiz)
		const s1 = () => {
			step(1)
			W.innerHTML = `<label class="drop" id="drop"><input type="file" accept=".csv" hidden id="file"><div style="font-size:15px;font-weight:600;color:var(--text)">Drop your CSV here or click to choose</div><div style="margin-top:6px">Columns: employee_code, full_name, mobile_no, user_type (Learner / Trainer), region, area, designation, manager_code, distributor_name</div></label>`
			const f = $('#file', W), drop = $('#drop', W)
			drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--yellow)' }
			drop.ondrop = (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]) }
			f.onchange = () => f.files[0] && upload(f.files[0])
		}
		const upload = async (file) => {
			W.innerHTML = '<div class="empty">Uploading and checking…</div>'
			const fd = new FormData()
			fd.append('file', file); fd.append('is_private', '1'); fd.append('doctype', 'Academy User Import')
			const up = await fetch('/api/method/upload_file', { method: 'POST', body: fd, headers: { 'X-Frappe-CSRF-Token': window.csrf_token, Accept: 'application/json' } }).then((r) => r.json())
			if (!up.message) { toast('Upload failed', true); return s1() }
			const ins = await fetch('/api/method/frappe.client.insert', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': window.csrf_token, Accept: 'application/json' }, body: JSON.stringify({ doc: { doctype: 'Academy User Import', import_file: up.message.file_url } }) }).then((r) => r.json())
			if (!ins.message) { toast('Could not start the import', true); return s1() }
			try { s2(ins.message.name, await api('imports.validate_import', { name: ins.message.name })) } catch (_) { s1() }
		}
		const s2 = (name, v) => {
			step(2)
			W.innerHTML = `<div class="kpis" style="margin-bottom:12px">
				<div class="kpi"><div class="l">Rows</div><div class="v">${v.total}</div></div>
				<div class="kpi"><div class="l">New users</div><div class="v">${v.creates}</div></div>
				<div class="kpi"><div class="l">Updates</div><div class="v">${v.updates}</div></div>
				<div class="kpi ${v.errors ? 'warn' : ''}"><div class="l">Errors</div><div class="v">${v.errors}</div><div class="s">${v.errors ? 'skipped on import' : 'all good'}</div></div></div>
				<div id="rows"></div>
				<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="b-back">Upload another file</button><button class="btn primary" id="b-go" ${v.valid ? '' : 'disabled'}>Import ${v.valid} users</button></div>`
			$('#rows', W).append(DataTable({
				rows: v.rows.map((r) => ({ ...r, status: r.errors.length ? 'Error' : r.action, errtxt: r.errors.join('; ') })),
				rowKey: 'row_no', exportName: 'import-check', defaultSort: 'status',
				columns: [
					{ key: 'row_no', label: 'Row', num: true },
					{ key: 'status', label: 'Status', html: (r) => badge(r.status, r.status === 'Error' ? 'r' : r.status === 'Create' ? 'g' : 'bl') },
					{ key: 'employee_code', label: 'Code' }, { key: 'full_name', label: 'Name' },
					{ key: 'academy_user_type', label: 'Type' }, { key: 'academy_region', label: 'Region' },
					{ key: 'errtxt', label: 'Problem', html: (r) => `<span class="err-txt">${esc(r.errtxt)}</span>` },
				],
			}))
			$('#b-back', W).onclick = s1
			$('#b-go', W).onclick = async (e) => {
				e.target.disabled = true; e.target.textContent = 'Importing…'
				step(3)
				try { s4(await api('imports.run_import', { name, skip_errors: 1 })) } catch (_) { e.target.disabled = false }
			}
		}
		const s4 = (r) => {
			step(4)
			loadLookups()
			W.innerHTML = `<div style="font-size:16px;font-weight:700;margin-bottom:8px">Import done ✅</div>
				<p>${r.created} users created, ${r.updated} updated${r.errors ? `, ${r.errors} skipped` : ''}.</p>
				${r.credentials_file ? `<div class="pw-box"><b>Login details file</b><br>Employee codes + temporary passwords for the new users. Share per region, privately. Users change the password at first login.<br><br><a class="btn primary" href="${esc(r.credentials_file)}" download>Download credentials CSV</a></div>` : ''}
				<div style="display:flex;gap:8px"><button class="btn" id="b-new">Import another file</button><a class="btn" href="#/users">Go to users</a></div>`
			$('#b-new', W).onclick = s1
		}
		s1()
		const past = await api('imports.list_imports', {}, true)
		if (past.length) {
			root.append(h('<div class="sec" style="margin-top:20px">Past imports</div>'))
			root.append(DataTable({ rows: past, exportName: 'imports', defaultSort: 'creation', defaultDir: 'desc', columns: [
				{ key: 'name', label: 'Import' }, { key: 'status', label: 'Status', html: (r) => badge(r.status, r.status === 'Imported' ? 'g' : '') },
				{ key: 'total_rows', label: 'Rows', num: true }, { key: 'created_count', label: 'Created', num: true }, { key: 'updated_count', label: 'Updated', num: true }, { key: 'error_rows', label: 'Errors', num: true },
				{ key: 'owner', label: 'By' }, { key: 'creation', label: 'Date', html: (r) => fmtDate(r.creation) },
				{ key: 'credentials_file', label: 'Logins', html: (r) => r.credentials_file ? `<a href="${esc(r.credentials_file)}" download onclick="event.stopPropagation()">Download</a>` : '—' },
			] }))
		}
	}

	// ---- Regions
	async function pageRegions() {
		const root = app()
		root.innerHTML = ''
		const form = (r = {}) => drawer(r.name ? `Edit ${r.name}` : 'Add region', `<div class="form"><div><label>Region *</label><input id="r-name" value="${esc(r.name || '')}" ${r.name ? 'disabled' : ''}></div><div><label>Zone</label><input id="r-zone" value="${esc(r.zone || '')}"></div></div>`, [
			{ label: 'Cancel', run: closeDrawer },
			{ label: 'Save', cls: 'primary', run: async () => {
				const n = $('#r-name').value.trim()
				if (!n) return toast('Region name is required', true)
				await api('meta.save_region', { data: { region_name: n, zone: $('#r-zone').value.trim(), is_active: 1 } })
				await loadLookups(); toast('Saved'); closeDrawer(); pageRegions()
			} },
		])
		root.append(pageHead('Regions', [{ label: 'Add region', cls: 'primary', run: () => form() }]))
		const stats = await api('reports.by_region', DR.args(), true)
		const rows = LK.regions.map((r) => ({ ...r, ...(stats.find((s) => s.region === r.name) || {}) , name: r.name }))
		root.append(DataTable({ rows, exportName: 'regions', defaultSort: 'name', columns: [
			{ key: 'name', label: 'Region', html: (r) => `<b>${esc(r.name)}</b>` }, { key: 'zone', label: 'Zone' },
			{ key: 'learners', label: 'Learners', num: true, html: (r) => num(r.learners || 0) },
			{ key: 'completion_pct', label: 'Completion', html: (r) => bar(r.completion_pct || 0) },
		], onRow: (r) => form(r) }))
	}

	// ---- Courses
	async function pageCourses() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Courses', [
			{ label: 'Open course builder', icon: 'ext', run: () => window.open('/lms/courses', '_blank') },
			{ label: 'New assignment', cls: 'primary', run: () => assignmentForm() },
		]))
		const rows = await api('assignments.list_courses', {}, true)
		root.append(DataTable({ rows, exportName: 'courses', defaultSort: 'title', columns: [
			{ key: 'title', label: 'Course', html: (r) => `<b>${esc(r.title)}</b>` },
			{ key: 'published', label: 'Status', html: (r) => r.published ? badge('Published', 'g') : badge('Draft') },
			{ key: 'category', label: 'Category' },
			{ key: 'lessons', label: 'Lessons', num: true },
			{ key: 'enrolled', label: 'Enrolled', num: true },
			{ key: 'completed', label: 'Completed', num: true },
			{ key: 'avg_progress', label: 'Avg progress', html: (r) => bar(r.avg_progress) },
			{ key: 'enable_certification', label: 'Certificate', html: (r) => r.enable_certification ? '🎓' : '—' },
		], onRow: (r) => window.open(`/lms/courses/${encodeURIComponent(r.name)}`, '_blank') }))
	}

	// ---- Assignments
	function assignmentForm(a = {}) {
		const opt = (arr, v) => arr.map((o) => `<option ${String(o.value ?? o) === String(v ?? '') ? 'selected' : ''} value="${esc(o.value ?? o)}">${esc(o.label ?? o)}</option>`).join('')
		const d = drawer(a.name ? 'Edit assignment' : 'New assignment', `<div class="form">
			<div class="full"><label>Course *</label><select id="a-course">${opt(LK.courses.map((c) => ({ value: c.name, label: c.title + (c.published ? '' : ' (draft: enrols when published)') })), a.course)}</select></div>
			<div><label>Assign to *</label><select id="a-type">${opt(['All Learners', 'Region', 'Designation', 'User'], a.target_type || 'All Learners')}</select></div>
			<div id="a-tgt"></div>
			<div><label>Due date</label><input type="date" id="a-due" value="${esc(a.due_date || '')}"></div>
			<div><label>Mandatory</label><select id="a-man">${opt([{ value: 1, label: 'Yes' }, { value: 0, label: 'No' }], a.mandatory ?? 1)}</select></div>
			<div class="full" style="color:var(--muted)">Matching learners are enrolled now, and new joiners who match are enrolled every night.</div>
		</div>`, [
			{ label: 'Cancel', run: closeDrawer },
			{ label: 'Save & enrol', cls: 'primary', run: async (btn) => {
				const tt = $('#a-type').value
				const data = { name: a.name, course: $('#a-course').value, target_type: tt, due_date: $('#a-due').value || null, mandatory: Number($('#a-man').value), is_active: 1 }
				const tv = $('#a-tv') && $('#a-tv').value
				if (tt === 'Region') data.target_region = tv
				if (tt === 'Designation') data.target_designation = tv
				if (tt === 'User') data.target_user = tv
				if (tt !== 'All Learners' && !tv) return toast('Pick who to assign to', true)
				btn.disabled = true
				try { const r = await api('assignments.save_assignment', { data }); toast(`Saved · ${r.enrolled} learners enrolled`); closeDrawer(); route() } finally { btn.disabled = false }
			} },
		])
		const tgt = () => {
			const tt = $('#a-type', d).value, box = $('#a-tgt', d)
			if (tt === 'Region') box.innerHTML = `<label>Region</label><select id="a-tv">${opt(LK.regions.map((r) => r.name), a.target_region)}</select>`
			else if (tt === 'Designation') box.innerHTML = `<label>Designation</label><select id="a-tv">${opt(LK.designations, a.target_designation)}</select>`
			else if (tt === 'User') box.innerHTML = `<label>User</label><select id="a-tv">${opt(LK.managers.map((m) => ({ value: m.name, label: `${m.full_name} (${m.employee_code})` })), a.target_user)}</select>`
			else box.innerHTML = ''
		}
		$('#a-type', d).onchange = tgt
		tgt()
	}
	async function pageAssignments() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Assignments', [{ label: 'New assignment', cls: 'primary', run: () => assignmentForm() }]))
		const rows = await api('assignments.list_assignments', {}, true)
		rows.forEach((r) => (r.target = r.target_type === 'Region' ? r.target_region : r.target_type === 'Designation' ? r.target_designation : r.target_type === 'User' ? r.target_user : 'Everyone'))
		const today = iso(new Date())
		root.append(DataTable({ rows, exportName: 'assignments', defaultSort: 'due_date', emptyText: 'No assignments yet. Create one to enrol learners in a course.', columns: [
			{ key: 'course_title', label: 'Course', html: (r) => `<b>${esc(r.course_title)}</b>` },
			{ key: 'target_type', label: 'Assigned to' }, { key: 'target', label: 'Target' },
			{ key: 'mandatory', label: 'Mandatory', html: (r) => r.mandatory ? badge('Mandatory', 'y') : 'Optional' },
			{ key: 'due_date', label: 'Due', html: (r) => r.due_date ? (r.due_date < today ? `<span style="color:var(--red)">${fmtDate(r.due_date)}</span>` : fmtDate(r.due_date)) : '—' },
			{ key: 'enrolled_count', label: 'Learners', num: true },
			{ key: 'is_active', label: 'Status', html: (r) => r.is_active ? badge('Active', 'g') : badge('Off') },
			{ key: 'last_synced', label: 'Last synced', html: (r) => fmtAgo(r.last_synced) },
		], onRow: (r) => assignmentForm(r) }))
	}

	// ---- Reports
	async function reportPage(title, method, columns, opts = {}) {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead(title, [], opts.dates !== false))
		const holder = h('<div><div class="empty">Loading…</div></div>')
		root.append(holder)
		const load = async () => {
			const rows = await api(method, opts.dates !== false ? DR.args() : {}, true)
			holder.innerHTML = ''
			holder.append(DataTable({ rows, rowKey: opts.rowKey || 'name', exportName: opts.exportName, columns, defaultSort: opts.sort, defaultDir: opts.dir, filters: opts.filters, onRow: opts.onRow, emptyText: opts.empty }))
		}
		DR.onChange(load)
		await load()
	}
	const R = {
		learners: () => reportPage('By learner', 'reports.by_learner', [
			{ key: 'employee_code', label: 'Code' }, { key: 'full_name', label: 'Name' }, { key: 'region', label: 'Region' }, { key: 'area', label: 'Area' }, { key: 'manager', label: 'Manager' },
			{ key: 'assigned', label: 'Assigned', num: true }, { key: 'completed', label: 'Completed', num: true },
			{ key: 'avg_progress', label: 'Progress', html: (r) => bar(r.avg_progress) },
			{ key: 'avg_quiz', label: 'Avg quiz', num: true, html: (r) => pct(r.avg_quiz) },
			{ key: 'lessons_done_in_period', label: 'Lessons (period)', num: true },
			{ key: 'last_login', label: 'Last login', html: (r) => fmtAgo(r.last_login), csv: (r) => r.last_login || '' },
		], { rowKey: 'user', exportName: 'report-by-learner', sort: 'avg_progress', filters: [{ key: 'region', label: 'Region', options: LK.regions.map((r) => r.name) }], onRow: (r) => userDetail(r.user) }),
		courses: () => reportPage('By course', 'reports.by_course', [
			{ key: 'title', label: 'Course', html: (r) => `<b>${esc(r.title)}</b>` }, { key: 'enrolled', label: 'Enrolled', num: true }, { key: 'started', label: 'Started', num: true }, { key: 'completed', label: 'Completed', num: true },
			{ key: 'completion_pct', label: 'Completion', html: (r) => bar(r.completion_pct) }, { key: 'avg_quiz', label: 'Avg quiz', num: true, html: (r) => pct(r.avg_quiz) }, { key: 'completed_in_period', label: 'Done (period)', num: true },
		], { rowKey: 'course', exportName: 'report-by-course', sort: 'enrolled', dir: 'desc' }),
		regions: () => reportPage('By region', 'reports.by_region', [
			{ key: 'region', label: 'Region', html: (r) => `<b>${esc(r.region)}</b>` }, { key: 'learners', label: 'Learners', num: true }, { key: 'active', label: 'Active (period)', num: true },
			{ key: 'enrolled', label: 'Enrolments', num: true }, { key: 'completed', label: 'Completed', num: true }, { key: 'completion_pct', label: 'Completion', html: (r) => bar(r.completion_pct) }, { key: 'avg_progress', label: 'Avg progress', html: (r) => bar(r.avg_progress) },
		], { rowKey: 'region', exportName: 'report-by-region', sort: 'completion_pct', onRow: (r) => { location.hash = '#/reports/learners'; setTimeout(() => { const s = $('.flt select'); if (s) { s.value = r.region; s.onchange() } }, 400) } }),
		overdue: () => reportPage('Overdue mandatory courses', 'reports.overdue', [
			{ key: 'employee_code', label: 'Code' }, { key: 'full_name', label: 'Name' }, { key: 'region', label: 'Region' }, { key: 'manager', label: 'Manager' },
			{ key: 'course_title', label: 'Course' }, { key: 'due_date', label: 'Due', html: (r) => fmtDate(r.due_date) },
			{ key: 'days_overdue', label: 'Days late', num: true, html: (r) => `<b style="color:var(--red)">${r.days_overdue}</b>` },
			{ key: 'progress', label: 'Progress', html: (r) => bar(r.progress) }, { key: 'last_login', label: 'Last login', html: (r) => fmtAgo(r.last_login) },
		], { dates: false, rowKey: 'user', exportName: 'overdue', sort: 'days_overdue', dir: 'desc', empty: 'Nobody is overdue 🎉', filters: [{ key: 'region', label: 'Region', options: LK.regions.map((r) => r.name) }], onRow: (r) => userDetail(r.user) }),
		quiz: () => reportPage('Quiz item analysis', 'reports.quiz_items', [
			{ key: 'quiz', label: 'Quiz' }, { key: 'question', label: 'Question' }, { key: 'attempts', label: 'Attempts', num: true },
			{ key: 'pct_correct', label: '% correct', html: (r) => `<span style="color:${r.pct_correct < 50 ? 'var(--red)' : 'inherit'}">${bar(r.pct_correct)}</span>` },
		], { rowKey: 'question_name', exportName: 'quiz-items', sort: 'pct_correct', empty: 'No quiz attempts in this period' }),
	}

	async function pageAudit() {
		const root = app()
		root.innerHTML = ''
		root.append(pageHead('Activity log'))
		const rows = await api('reports.audit_log', {}, true)
		root.append(DataTable({ rows, rowKey: 'creation', exportName: 'activity-log', defaultSort: 'creation', defaultDir: 'desc', columns: [
			{ key: 'creation', label: 'When', html: (r) => `${fmtDate(r.creation)} ${String(r.creation).slice(11, 16)}` },
			{ key: 'actor', label: 'By' }, { key: 'action', label: 'Action' }, { key: 'target_type', label: 'Type' }, { key: 'target_name', label: 'Target' },
		] }))
	}

	// -------------------------------------------------------------- router
	const ROUTES = {
		overview: pageOverview, users: pageUsers, imports: pageImports, regions: pageRegions, courses: pageCourses, assignments: pageAssignments,
		'reports/learners': R.learners, 'reports/courses': R.courses, 'reports/regions': R.regions, 'reports/overdue': R.overdue, 'reports/quiz': R.quiz, audit: pageAudit,
	}
	async function route() {
		const r = (location.hash || '#/overview').slice(2) || 'overview'
		const fn = ROUTES[r] || pageOverview
		renderNav(ROUTES[r] ? r : 'overview')
		closeDrawer()
		try { await fn() } catch (e) { console.error(e); if (!app().children.length) app().innerHTML = `<div class="empty">Couldn't load this page. ${esc(e.message)}</div>` }
	}
	window.addEventListener('hashchange', route)

	// --------------------------------------------------------- ⌘K palette
	const cmd = { el: $('#cmdk'), input: $('#cmdk-input'), res: $('#cmdk-res'), items: [], idx: 0, t: null }
	const pages = Object.keys(ROUTES).map((r) => ({ type: 'Page', label: NAV.flatMap((g) => g.items).find((i) => i.r === r)?.l || r, go: () => (location.hash = '#/' + r) }))
	function openCmd() { cmd.el.classList.add('on'); $('#scrim').classList.add('on'); cmd.input.value = ''; drawCmd(pages); cmd.input.focus() }
	function closeCmd() { cmd.el.classList.remove('on'); if (!$('#drawer').classList.contains('on')) $('#scrim').classList.remove('on') }
	function drawCmd(items) {
		cmd.items = items; cmd.idx = 0
		let last = ''
		cmd.res.innerHTML = items.length ? items.map((it, i) => { const g = it.type !== last ? `<div class="g">${it.type}s</div>` : ''; last = it.type; return `${g}<div class="it ${i === 0 ? 'on' : ''}" data-i="${i}">${esc(it.label)}<small>${esc(it.sub || '')}</small></div>` }).join('') : '<div class="empty">No results</div>'
		$$('.it', cmd.res).forEach((e) => (e.onclick = () => { closeCmd(); items[e.dataset.i].go() }))
	}
	cmd.input.oninput = () => {
		const q = cmd.input.value.trim().toLowerCase()
		const pg = pages.filter((p) => p.label.toLowerCase().includes(q))
		clearTimeout(cmd.t)
		if (q.length < 2) return drawCmd(pg)
		cmd.t = setTimeout(async () => {
			const r = await api('meta.search', { q }, true)
			drawCmd([...r.users.map((u) => ({ type: 'Learner', label: u.full_name, sub: `${u.employee_code} · ${u.academy_region || ''}`, go: () => userDetail(u.name) })),
				...r.courses.map((c) => ({ type: 'Course', label: c.title, sub: 'Open in LMS', go: () => window.open(`/lms/courses/${encodeURIComponent(c.name)}`, '_blank') })), ...pg])
		}, 180)
	}
	cmd.input.onkeydown = (e) => {
		const its = $$('.it', cmd.res)
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault()
			cmd.idx = (cmd.idx + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length
			its.forEach((x, i) => x.classList.toggle('on', i === cmd.idx))
			its[cmd.idx]?.scrollIntoView({ block: 'nearest' })
		}
		if (e.key === 'Enter' && cmd.items[cmd.idx]) { closeCmd(); cmd.items[cmd.idx].go() }
	}
	document.addEventListener('keydown', (e) => {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmd.el.classList.contains('on') ? closeCmd() : openCmd() }
		if (e.key === 'Escape') { closeCmd(); closeDrawer(); $('#drp').classList.remove('on') }
	})
	$('#open-cmdk').onclick = openCmd
	$('#scrim').addEventListener('click', closeCmd)

	// ------------------------------------------------------- theme + me
	$('#theme-toggle').onclick = () => {
		const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
		document.documentElement.setAttribute('data-theme', t)
		try { localStorage.setItem('academy-theme', t) } catch (_) {}
	}
	$('#me').onclick = () => drawer(window.ACADEMY.fullName, `<p>${window.ACADEMY.isSuper ? 'Super Admin' : 'HO Admin'}</p><p><a href="/academy-change-password">Change password</a></p><p><a href="/lms">Open learner app</a></p>${window.ACADEMY.isSuper ? '<p><a href="/app" target="_blank">Frappe desk (system settings)</a></p>' : ''}`, [
		{ label: 'Log out', cls: 'danger', run: async () => { await fetch('/api/method/logout', { method: 'POST', headers: { 'X-Frappe-CSRF-Token': window.csrf_token } }); location.href = '/login' } },
	])

	// ---------------------------------------------------------------- boot
	loadLookups().then(route).catch(() => route())
})()
