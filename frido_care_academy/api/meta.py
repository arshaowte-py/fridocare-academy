import frappe

from frido_care_academy.api.common import audit, parse_json, require_admin


@frappe.whitelist()
def lookups():
	"""Dropdown data for the Control Room."""
	require_admin()
	return {
		"regions": frappe.get_all("Academy Region", filters={"is_active": 1}, fields=["name", "zone"], order_by="name"),
		"designations": sorted(
			{
				d
				for d in frappe.get_all("User", filters={"academy_designation": ["is", "set"]}, pluck="academy_designation")
				if d
			}
		),
		"courses": frappe.get_all("LMS Course", fields=["name", "title", "published"], order_by="title"),
		"managers": frappe.get_all(
			"User",
			filters={"enabled": 1, "employee_code": ["is", "set"]},
			fields=["name", "full_name", "employee_code"],
			order_by="full_name",
		),
	}


@frappe.whitelist()
def save_region(data):
	require_admin()
	data = parse_json(data)
	name = data.get("region_name", "").strip()
	if frappe.db.exists("Academy Region", name):
		doc = frappe.get_doc("Academy Region", name)
		doc.update({"zone": data.get("zone"), "is_active": data.get("is_active", 1)})
		doc.save(ignore_permissions=True)
	else:
		doc = frappe.get_doc({"doctype": "Academy Region", **data}).insert(ignore_permissions=True)
	audit("Save region", "Academy Region", doc.name, data)
	return doc.name


@frappe.whitelist()
def search(q):
	"""⌘K search across learners and courses."""
	require_admin()
	like = f"%{q}%"
	users = frappe.db.sql(
		"""select name, full_name, employee_code, academy_region from `tabUser`
		where ifnull(employee_code,'') != '' and (full_name like %s or employee_code like %s or mobile_no like %s)
		limit 8""",
		(like, like, like),
		as_dict=True,
	)
	courses = frappe.db.sql(
		"select name, title from `tabLMS Course` where title like %s limit 6", (like,), as_dict=True
	)
	return {"users": users, "courses": courses}
