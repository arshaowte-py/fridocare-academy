"""Inject the Frido theme into the Frappe LMS single-page app.

The LMS shell (/lms) is a pre-built Vue app. Rather than fork it, we add one
stylesheet link to its HTML on the way out. The stylesheet overrides frappe-ui's
CSS variables (colours, radius, font), so every LMS screen picks up the Frido look.
"""

import frappe

THEME_CSS = "/assets/frido_care_academy/css/academy-theme.css"
THEME_JS = "/assets/frido_care_academy/js/academy-theme.js"


def inject_theme(response, request):
	try:
		path = request.path or ""
		if not path.startswith("/lms"):
			return
		if response.status_code != 200 or not (response.mimetype or "").startswith("text/html"):
			return
		if response.direct_passthrough:
			return

		html = response.get_data(as_text=True)
		if THEME_CSS in html or "</head>" not in html:
			return

		v = frappe.utils.get_build_version() if hasattr(frappe.utils, "get_build_version") else ""
		tags = (
			f'<link rel="stylesheet" href="{THEME_CSS}?v={v}">'
			f'<script defer src="{THEME_JS}?v={v}"></script>'
			'<meta name="theme-color" content="#FFD100">'
		)
		response.set_data(html.replace("</head>", tags + "</head>", 1))
	except Exception:
		frappe.logger("frido_care_academy").exception("theme injection failed")
