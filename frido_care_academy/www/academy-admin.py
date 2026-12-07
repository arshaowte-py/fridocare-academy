import frappe

from frido_care_academy.constants import ADMIN_ROLES

no_cache = True


def get_context(context):
	user = frappe.session.user
	if user == "Guest":
		frappe.local.flags.redirect_location = "/login?redirect-to=/academy-admin"
		raise frappe.Redirect
	roles = frappe.get_roles(user)
	if not set(ADMIN_ROLES) & set(roles):
		frappe.local.flags.redirect_location = "/lms"
		raise frappe.Redirect

	ws = frappe.get_single("Website Settings")
	context.logo = ws.banner_image or ws.app_logo
	context.favicon = ws.favicon
	context.full_name = frappe.db.get_value("User", user, "full_name")
	context.is_super_admin = "System Manager" in roles
	context.no_header = True
	return context
