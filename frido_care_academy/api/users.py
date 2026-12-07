"""User control for HO Admins (Control Room)."""

import frappe
from frappe import _
from frappe.utils.password import update_password

from frido_care_academy.api.common import audit, gen_password, is_super_admin, parse_json, require_admin
from frido_care_academy.auth import clear_cache
from frido_care_academy.constants import HO_GRANTABLE_USER_TYPES, USER_TYPE_ROLES, USER_TYPES
from frido_care_academy.overrides.user import normalise_code

PROFILE_FIELDS = [
	"academy_region",
	"academy_area",
	"academy_designation",
	"academy_manager",
	"distributor_name",
	"mobile_no",
]


def _check_type_allowed(user_type: str):
	if user_type not in USER_TYPES:
		frappe.throw(_("Unknown user type {0}").format(user_type))
	if user_type not in HO_GRANTABLE_USER_TYPES and not is_super_admin():
		frappe.throw(_("Only a Super Admin can create or promote {0} users.").format(user_type), frappe.PermissionError)


def _apply_type_roles(user_doc, user_type: str):
	"""Set roles for the user type. Keeps unrelated roles (e.g. System Manager on super admins)."""
	managed = {r for roles in USER_TYPE_ROLES.values() for r in roles}
	keep = [r.role for r in user_doc.roles if r.role not in managed]
	user_doc.set("roles", [])
	for role in keep + USER_TYPE_ROLES[user_type]:
		user_doc.append("roles", {"role": role})
	user_doc.academy_user_type = user_type


def _manager_user(manager_code: str | None):
	if not manager_code:
		return None
	return frappe.db.get_value("User", {"employee_code": normalise_code(manager_code)}, "name")


def _split_name(full_name: str):
	parts = (full_name or "").strip().split()
	if not parts:
		frappe.throw(_("Name is required"))
	return parts[0], " ".join(parts[1:]) or None


def upsert_user(row: dict, *, reset_existing_password=False) -> dict:
	"""Create or update one user from a dict (shared by the form and the CSV import).
	Returns {user, action, password}. password is set only when a new temp password was issued."""
	code = normalise_code(row.get("employee_code"))
	if not code:
		frappe.throw(_("Employee Code is required"))
	user_type = (row.get("academy_user_type") or row.get("user_type") or "Learner").strip()
	_check_type_allowed(user_type)

	existing = frappe.db.get_value("User", {"employee_code": code}, "name")
	first, last = _split_name(row.get("full_name") or "")
	email = (row.get("email") or "").strip().lower() or None
	password = None

	if existing:
		doc = frappe.get_doc("User", existing)
		action = "Update"
	else:
		doc = frappe.new_doc("User")
		doc.employee_code = code
		doc.email = email
		doc.send_welcome_email = 0
		doc.user_type = "Website User"
		action = "Create"

	# Note: an existing user's login email is never changed by an update/import.
	doc.first_name, doc.last_name = first, last
	for field in PROFILE_FIELDS:
		if field == "academy_manager":
			continue
		val = row.get(field)
		if val not in (None, ""):
			doc.set(field, str(val).strip())
	mgr = _manager_user(row.get("manager_code"))
	if mgr:
		doc.academy_manager = mgr
	if row.get("academy_region") and not frappe.db.exists("Academy Region", row["academy_region"]):
		frappe.throw(_("Region {0} does not exist").format(row["academy_region"]))

	_apply_type_roles(doc, user_type)
	doc.enabled = 1 if action == "Create" else doc.enabled

	if action == "Create" or reset_existing_password:
		password = gen_password()
		doc.new_password = password
		doc.must_change_password = 1

	doc.flags.no_welcome_mail = True
	doc.save(ignore_permissions=True) if existing else doc.insert(ignore_permissions=True)
	clear_cache(doc.name)
	return {"user": doc.name, "action": action, "password": password, "employee_code": code}


# ---------------------------------------------------------------------------
# Whitelisted API
# ---------------------------------------------------------------------------


@frappe.whitelist()
def create_user(data):
	require_admin()
	data = parse_json(data)
	if frappe.db.exists("User", {"employee_code": normalise_code(data.get("employee_code"))}):
		frappe.throw(_("Employee Code {0} already exists").format(data.get("employee_code")))
	res = upsert_user(data)
	audit("Create user", "User", res["user"], {k: v for k, v in data.items() if k != "password"})
	return res


@frappe.whitelist()
def update_user(user, data):
	require_admin()
	data = parse_json(data)
	doc = frappe.get_doc("User", user)
	data["employee_code"] = doc.employee_code
	data.setdefault("full_name", doc.full_name)
	data.setdefault("academy_user_type", doc.academy_user_type or "Learner")
	res = upsert_user(data)
	audit("Update user", "User", user, data)
	return res


@frappe.whitelist()
def set_active(user, active):
	require_admin()
	active = int(active)
	doc = frappe.get_doc("User", user)
	if not is_super_admin() and {"System Manager", "Academy HO Admin"} & set(frappe.get_roles(user)):
		frappe.throw(_("Only a Super Admin can change an admin account."), frappe.PermissionError)
	if doc.name == frappe.session.user:
		frappe.throw(_("You can't deactivate yourself."))
	doc.enabled = active
	doc.save(ignore_permissions=True)
	if not active:
		frappe.sessions.clear_sessions(user=user, force=True)
	audit("Activate user" if active else "Deactivate user", "User", user)
	return {"user": user, "enabled": active}


@frappe.whitelist()
def reset_password(user):
	require_admin()
	if not is_super_admin() and {"System Manager", "Academy HO Admin"} & set(frappe.get_roles(user)):
		frappe.throw(_("Only a Super Admin can reset an admin's password."), frappe.PermissionError)
	password = gen_password()
	update_password(user, password)
	frappe.db.set_value("User", user, "must_change_password", 1)
	frappe.sessions.clear_sessions(user=user, force=True)
	clear_cache(user)
	audit("Reset password", "User", user)
	code = frappe.db.get_value("User", user, "employee_code")
	return {"user": user, "employee_code": code, "password": password}


@frappe.whitelist()
def bulk_action(users, action, value=None):
	require_admin()
	users = parse_json(users) if isinstance(users, str) else users
	done = 0
	for u in users:
		if action == "deactivate":
			set_active(u, 0)
		elif action == "activate":
			set_active(u, 1)
		elif action == "region":
			if not frappe.db.exists("Academy Region", value):
				frappe.throw(_("Region {0} does not exist").format(value))
			frappe.db.set_value("User", u, "academy_region", value)
		elif action == "assign_course":
			from frido_care_academy.api.assignments import enroll

			enroll(u, value)
		else:
			frappe.throw(_("Unknown action"))
		done += 1
	audit(f"Bulk {action}", "User", f"{done} users", {"users": users, "value": value})
	return {"done": done}


@frappe.whitelist()
def list_users(filters=None):
	require_admin()
	filters = parse_json(filters)
	conditions = ["u.name not in ('Administrator', 'Guest')", "ifnull(u.employee_code, '') != ''"]
	values = {}
	if filters.get("region"):
		conditions.append("u.academy_region = %(region)s")
		values["region"] = filters["region"]
	if filters.get("user_type"):
		conditions.append("u.academy_user_type = %(user_type)s")
		values["user_type"] = filters["user_type"]
	if filters.get("status") in ("Active", "Inactive"):
		conditions.append("u.enabled = %(enabled)s")
		values["enabled"] = 1 if filters["status"] == "Active" else 0

	rows = frappe.db.sql(
		f"""
		select u.name as user, u.employee_code, u.full_name, u.academy_user_type as user_type,
			u.academy_region as region, u.academy_area as area, u.academy_designation as designation,
			m.full_name as manager, u.distributor_name, u.mobile_no, u.enabled, u.last_login,
			u.must_change_password, u.creation,
			(select count(*) from `tabLMS Enrollment` e where e.member = u.name) as enrolled,
			(select count(*) from `tabLMS Enrollment` e where e.member = u.name and e.progress >= 100) as completed,
			(select round(avg(e.progress)) from `tabLMS Enrollment` e where e.member = u.name) as avg_progress
		from `tabUser` u
		left join `tabUser` m on m.name = u.academy_manager
		where {" and ".join(conditions)}
		order by u.creation desc
		""",
		values,
		as_dict=True,
	)
	return rows


@frappe.whitelist()
def get_user(user):
	require_admin()
	u = frappe.db.get_value(
		"User",
		user,
		[
			"name as user",
			"employee_code",
			"full_name",
			"first_name",
			"last_name",
			"email",
			"academy_user_type as user_type",
			"academy_region as region",
			"academy_area as area",
			"academy_designation as designation",
			"academy_manager as manager",
			"distributor_name",
			"mobile_no",
			"enabled",
			"last_login",
			"must_change_password",
			"creation",
		],
		as_dict=True,
	)
	if not u:
		frappe.throw(_("User not found"), frappe.DoesNotExistError)
	u.enrollments = frappe.db.sql(
		"""select e.course, c.title, e.progress, e.creation as enrolled_on, e.modified as last_activity,
			e.certificate
		from `tabLMS Enrollment` e join `tabLMS Course` c on c.name = e.course
		where e.member = %s order by e.modified desc""",
		user,
		as_dict=True,
	)
	u.quizzes = frappe.get_all(
		"LMS Quiz Submission",
		filters={"member": user},
		fields=["quiz_title", "course", "percentage", "passing_percentage", "creation"],
		order_by="creation desc",
		limit=50,
	)
	u.certificates = frappe.get_all(
		"LMS Certificate", filters={"member": user}, fields=["name", "course_title", "issue_date"]
	)
	u.audit = frappe.get_all(
		"Academy Audit Log",
		filters={"target_name": user},
		fields=["action", "actor", "creation"],
		order_by="creation desc",
		limit=30,
	)
	return u
