"""Course assignment: who must take which course, by when.

An assignment targets All Learners / a Region / a Designation / one User. Saving it
enrols every matching active learner (LMS Enrollment). A nightly job re-runs all
active assignments so new joiners are enrolled automatically.
"""

import frappe
from frappe import _
from frappe.utils import now_datetime

from frido_care_academy.api.common import audit, parse_json, require_admin


def matching_users(asg) -> list[str]:
	filters = {"enabled": 1, "employee_code": ["is", "set"], "academy_user_type": ["in", ["Learner", "Trainer"]]}
	if asg.target_type == "Region":
		filters["academy_region"] = asg.target_region
	elif asg.target_type == "Designation":
		filters["academy_designation"] = asg.target_designation
	elif asg.target_type == "User":
		return [asg.target_user] if asg.target_user else []
	return frappe.get_all("User", filters=filters, pluck="name")


def enroll(user: str, course: str) -> bool:
	"""Enrol a user in a course (idempotent). Returns True if a new enrolment was created."""
	if frappe.db.exists("LMS Enrollment", {"member": user, "course": course}):
		return False
	frappe.get_doc(
		{"doctype": "LMS Enrollment", "member": user, "course": course, "member_type": "Student", "role": "Member"}
	).insert(ignore_permissions=True)
	return True


def sync_assignment(name: str) -> int:
	asg = frappe.get_doc("Academy Course Assignment", name)
	if not asg.is_active:
		return 0
	if not frappe.db.get_value("LMS Course", asg.course, "published"):
		return 0
	users = matching_users(asg)
	for u in users:
		enroll(u, asg.course)
	asg.db_set({"enrolled_count": len(users), "last_synced": now_datetime()}, update_modified=False)
	return len(users)


def sync_all_assignments():
	for name in frappe.get_all("Academy Course Assignment", filters={"is_active": 1}, pluck="name"):
		try:
			sync_assignment(name)
			frappe.db.commit()
		except Exception:
			frappe.db.rollback()
			frappe.log_error(title=f"Academy assignment sync failed: {name}")


def on_course_update(doc, method=None):
	"""When a course gets published, apply any assignments waiting on it."""
	if doc.published and doc.has_value_changed("published"):
		for name in frappe.get_all("Academy Course Assignment", filters={"course": doc.name, "is_active": 1}, pluck="name"):
			frappe.enqueue(sync_assignment, name=name, queue="short", enqueue_after_commit=True)


# ---------------------------------------------------------------------------


@frappe.whitelist()
def list_assignments():
	require_admin()
	return frappe.get_all(
		"Academy Course Assignment",
		fields=[
			"name",
			"course",
			"course_title",
			"target_type",
			"target_region",
			"target_designation",
			"target_user",
			"mandatory",
			"due_date",
			"is_active",
			"enrolled_count",
			"last_synced",
			"creation",
		],
		order_by="creation desc",
	)


@frappe.whitelist()
def save_assignment(data):
	require_admin()
	data = parse_json(data)
	if data.get("name"):
		doc = frappe.get_doc("Academy Course Assignment", data["name"])
		doc.update(data)
		doc.save(ignore_permissions=True)
	else:
		data["doctype"] = "Academy Course Assignment"
		doc = frappe.get_doc(data).insert(ignore_permissions=True)
	count = sync_assignment(doc.name)
	audit("Save assignment", "Academy Course Assignment", doc.name, data)
	return {"name": doc.name, "enrolled": count}


@frappe.whitelist()
def delete_assignment(name):
	require_admin()
	frappe.db.set_value("Academy Course Assignment", name, "is_active", 0)
	audit("Deactivate assignment", "Academy Course Assignment", name)
	return {"name": name}


@frappe.whitelist()
def list_courses():
	require_admin()
	return frappe.db.sql(
		"""select c.name, c.title, c.published, c.category, c.lessons, c.enable_certification,
			(select count(*) from `tabLMS Enrollment` e where e.course = c.name) as enrolled,
			(select count(*) from `tabLMS Enrollment` e where e.course = c.name and e.progress >= 100) as completed,
			(select round(avg(e.progress)) from `tabLMS Enrollment` e where e.course = c.name) as avg_progress
		from `tabLMS Course` c order by c.modified desc""",
		as_dict=True,
	)
