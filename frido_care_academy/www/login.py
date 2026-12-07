"""Frido Care Academy login: Employee Code + Password. Overrides Frappe's /login."""

import frappe
from frappe.www.login import sanitize_redirect

from frido_care_academy.auth import landing_page

no_cache = True


def get_context(context):
	redirect_to = sanitize_redirect(frappe.local.request.args.get("redirect-to"))
	if frappe.session.user != "Guest":
		frappe.local.flags.redirect_location = redirect_to or landing_page(frappe.session.user)
		raise frappe.Redirect

	ws = frappe.get_single("Website Settings")
	context.no_header = True
	context.logo = ws.banner_image or ws.app_logo
	context.favicon = ws.favicon
	context.redirect_to = redirect_to or ""
	context.title = "Log in"
	return context
