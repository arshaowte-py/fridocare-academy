"""User rules for Frido Care Academy.

- Employee code is the login: username = EMPLOYEE_CODE (upper case).
- Users without a real email get a synthetic one, and never get emails.
- Only a System Manager may grant admin roles. HO Admins can create Learners and
  Trainers only. Enforced here (server side), not just in the Control Room UI.
"""

import re

import frappe
from frappe import _

from frido_care_academy.constants import HO_GRANTABLE_ROLES, SYNTHETIC_EMAIL_DOMAIN

CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{1,29}$")


def normalise_code(code: str | None) -> str | None:
	if not code:
		return None
	return str(code).strip().upper()


def synthetic_email(code: str) -> str:
	return f"{code.lower()}@{SYNTHETIC_EMAIL_DOMAIN}"


def is_synthetic(email: str | None) -> bool:
	return bool(email) and email.lower().endswith("@" + SYNTHETIC_EMAIL_DOMAIN)


def before_validate(doc, method=None):
	if not doc.get("employee_code"):
		return

	code = normalise_code(doc.employee_code)
	if not CODE_RE.match(code):
		frappe.throw(
			_("Employee Code {0} is not valid. Use letters, numbers, - or _ (2 to 30 characters).").format(
				frappe.bold(doc.employee_code)
			)
		)
	doc.employee_code = code
	doc.username = code

	if not doc.email:
		doc.email = synthetic_email(code)
		if doc.is_new():
			doc.name = doc.email

	if is_synthetic(doc.email):
		doc.send_welcome_email = 0
		doc.thread_notify = 0
		doc.send_me_a_copy = 0


def validate(doc, method=None):
	if frappe.flags.in_install or frappe.flags.in_migrate or frappe.session.user == "Administrator":
		return
	if "System Manager" in frappe.get_roles():
		return

	new_roles = {r.role for r in doc.get("roles", [])}
	old_roles = set()
	if not doc.is_new():
		old_roles = set(frappe.get_all("Has Role", filters={"parent": doc.name}, pluck="role"))

	added = new_roles - old_roles
	forbidden = sorted(r for r in added if r not in HO_GRANTABLE_ROLES)
	if forbidden:
		frappe.throw(
			_("You can't grant these roles: {0}. Ask a Super Admin.").format(", ".join(forbidden)),
			frappe.PermissionError,
		)

	# An HO Admin may not edit another admin's account at all
	if not doc.is_new() and old_roles & {"System Manager", "Academy HO Admin"} and doc.name != frappe.session.user:
		frappe.throw(_("Only a Super Admin can change an admin account."), frappe.PermissionError)
