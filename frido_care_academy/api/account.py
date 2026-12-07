import frappe
from frappe import _
from frappe.utils.password import check_password, update_password

from frido_care_academy.auth import clear_cache, landing_page


@frappe.whitelist()
def change_password(old_password, new_password):
	"""First-login (and any later) password change for the signed-in user."""
	user = frappe.session.user
	if user == "Guest":
		frappe.throw(_("Please log in first"), frappe.AuthenticationError)

	try:
		check_password(user, old_password)
	except frappe.AuthenticationError:
		frappe.throw(_("Current password is wrong"))

	if len(new_password or "") < 8 or not any(c.isdigit() for c in new_password) or not any(
		c.isalpha() for c in new_password
	):
		frappe.throw(_("Use at least 8 characters with letters and numbers."))
	if new_password == old_password:
		frappe.throw(_("New password must be different from the temporary one."))

	from frappe.core.doctype.user.user import test_password_strength

	strength = test_password_strength(new_password, user_data=(user,))
	if strength and not strength.get("feedback", {}).get("password_policy_validation_passed", True):
		frappe.throw(_("This password is too easy to guess. Try a longer one."))

	update_password(user, new_password, logout_all_sessions=False)
	frappe.db.set_value("User", user, "must_change_password", 0)
	clear_cache(user)
	return {"home_page": landing_page(user)}


@frappe.whitelist()
def whoami():
	user = frappe.session.user
	if user == "Guest":
		return {"user": "Guest"}
	u = frappe.db.get_value(
		"User", user, ["full_name", "employee_code", "academy_user_type", "academy_region"], as_dict=True
	)
	u.user = user
	u.roles = frappe.get_roles(user)
	u.is_super_admin = "System Manager" in u.roles
	return u
