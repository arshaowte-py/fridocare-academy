import frappe

no_cache = True


def get_context(context):
	if frappe.session.user == "Guest":
		frappe.local.flags.redirect_location = "/login?redirect-to=/academy-change-password"
		raise frappe.Redirect
	ws = frappe.get_single("Website Settings")
	context.logo = ws.banner_image or ws.app_logo
	context.favicon = ws.favicon
	context.full_name = frappe.db.get_value("User", frappe.session.user, "first_name")
	context.forced = bool(frappe.db.get_value("User", frappe.session.user, "must_change_password"))
	return context
