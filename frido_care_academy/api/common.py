import json
import secrets

import frappe

from frido_care_academy.constants import ADMIN_ROLES

# No 0/O, 1/l/I: these temp passwords are read out over the phone
_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz"
_DIGITS = "23456789"


def require_admin():
	frappe.only_for(ADMIN_ROLES)


def is_super_admin(user: str | None = None) -> bool:
	return "System Manager" in frappe.get_roles(user or frappe.session.user)


def gen_password(length: int = 10) -> str:
	"""Readable temp password: letters + digits, always with both, never ambiguous."""
	while True:
		chars = [secrets.choice(_ALPHA + _DIGITS) for _ in range(length - 2)]
		chars += [secrets.choice(_DIGITS), secrets.choice(_ALPHA)]
		secrets.SystemRandom().shuffle(chars)
		pw = "".join(chars)
		if any(c.isdigit() for c in pw) and any(c.isalpha() for c in pw):
			return pw


def audit(action: str, target_type: str = "", target_name: str = "", details: dict | None = None):
	frappe.get_doc(
		{
			"doctype": "Academy Audit Log",
			"actor": frappe.session.user,
			"action": action,
			"target_type": target_type,
			"target_name": target_name,
			"details": json.dumps(details or {}, default=str, indent=1),
		}
	).insert(ignore_permissions=True)


def parse_json(value):
	if isinstance(value, str):
		return json.loads(value) if value else {}
	return value or {}
