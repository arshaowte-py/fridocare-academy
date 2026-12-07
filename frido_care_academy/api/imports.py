"""Bulk user import from CSV: validate (dry run) -> import -> credentials CSV.

CSV columns (header row required, order doesn't matter):
employee_code, full_name, mobile_no, email, user_type, region, area, designation,
manager_code, distributor_name
"""

import csv
import io

import frappe
from frappe import _
from frappe.utils.file_manager import save_file

from frido_care_academy.api.common import audit, is_super_admin, require_admin
from frido_care_academy.constants import HO_GRANTABLE_USER_TYPES, USER_TYPES
from frido_care_academy.overrides.user import CODE_RE, normalise_code

COLUMN_ALIASES = {
	"employee_code": ["employee_code", "emp_code", "code", "employee code"],
	"full_name": ["full_name", "name", "full name"],
	"mobile_no": ["mobile_no", "phone", "mobile", "mobile no"],
	"email": ["email", "email_id"],
	"academy_user_type": ["user_type", "academy_user_type", "type", "role"],
	"academy_region": ["region", "academy_region", "gt_region"],
	"academy_area": ["area", "city", "academy_area", "gt_area"],
	"academy_designation": ["designation", "academy_designation", "gt_designation"],
	"manager_code": ["manager_code", "manager", "reporting_manager_code"],
	"distributor_name": ["distributor_name", "distributor", "partner"],
}
MAX_ROWS = 5000


def read_csv(file_url: str) -> list[dict]:
	file_doc = frappe.get_doc("File", {"file_url": file_url})
	content = file_doc.get_content()
	if isinstance(content, bytes):
		content = content.decode("utf-8-sig")
	reader = csv.DictReader(io.StringIO(content))
	header_map = {}
	for h in reader.fieldnames or []:
		key = (h or "").strip().lower()
		for field, aliases in COLUMN_ALIASES.items():
			if key in aliases:
				header_map[h] = field
	if "employee_code" not in header_map.values() or "full_name" not in header_map.values():
		frappe.throw(_("CSV must have at least employee_code and full_name columns."))
	rows = []
	for raw in reader:
		row = {header_map[k]: (v or "").strip() for k, v in raw.items() if k in header_map}
		if any(row.values()):
			rows.append(row)
	if len(rows) > MAX_ROWS:
		frappe.throw(_("Max {0} rows per import. Split the file.").format(MAX_ROWS))
	return rows


def check_rows(rows: list[dict]) -> list[dict]:
	regions = set(frappe.get_all("Academy Region", pluck="name"))
	region_lc = {r.lower(): r for r in regions}
	existing_codes = set(frappe.get_all("User", filters={"employee_code": ["is", "set"]}, pluck="employee_code"))
	file_codes = {normalise_code(r.get("employee_code")) for r in rows}
	seen = set()
	super_admin = is_super_admin()
	results = []
	for i, row in enumerate(rows, start=2):  # row 1 = header
		errors = []
		code = normalise_code(row.get("employee_code"))
		row["employee_code"] = code
		if not code:
			errors.append("Employee code missing")
		elif not CODE_RE.match(code):
			errors.append("Invalid employee code")
		elif code in seen:
			errors.append("Duplicate code in file")
		seen.add(code)
		if not row.get("full_name"):
			errors.append("Name missing")
		ut = (row.get("academy_user_type") or "Learner").title().replace("Ho ", "HO ")
		row["academy_user_type"] = ut
		if ut not in USER_TYPES:
			errors.append(f"User type must be one of {', '.join(USER_TYPES)}")
		elif ut not in HO_GRANTABLE_USER_TYPES and not super_admin:
			errors.append(f"Only a Super Admin can create {ut} users")
		reg = row.get("academy_region")
		if reg:
			if reg.lower() in region_lc:
				row["academy_region"] = region_lc[reg.lower()]
			else:
				errors.append(f"Unknown region '{reg}'")
		mgr = normalise_code(row.get("manager_code"))
		if mgr and mgr not in existing_codes and mgr not in file_codes:
			errors.append(f"Manager code {mgr} not found")
		email = row.get("email")
		if email and not frappe.utils.validate_email_address(email):
			errors.append("Invalid email")
		results.append(
			{
				"row_no": i,
				"row": row,
				"action": "Update" if code in existing_codes else "Create",
				"errors": errors,
			}
		)
	return results


def _fill_rows(doc, results, done=None):
	doc.set("rows", [])
	for r in results:
		status = "Error" if r["errors"] else ("Done" if done else "OK")
		doc.append(
			"rows",
			{
				"row_no": r["row_no"],
				"employee_code": r["row"].get("employee_code"),
				"full_name": r["row"].get("full_name"),
				"action": "Skip" if r["errors"] else r["action"],
				"status": status,
				"message": "; ".join(r["errors"]) or r.get("message", ""),
				"user": r.get("user"),
			},
		)


@frappe.whitelist()
def validate_import(name):
	"""Dry run: check every row, change nothing."""
	require_admin()
	doc = frappe.get_doc("Academy User Import", name)
	results = check_rows(read_csv(doc.import_file))
	errors = sum(1 for r in results if r["errors"])
	_fill_rows(doc, results)
	doc.total_rows = len(results)
	doc.error_rows = errors
	doc.valid_rows = len(results) - errors
	doc.status = "Validated"
	doc.save(ignore_permissions=True)
	return {
		"total": len(results),
		"valid": len(results) - errors,
		"errors": errors,
		"creates": sum(1 for r in results if not r["errors"] and r["action"] == "Create"),
		"updates": sum(1 for r in results if not r["errors"] and r["action"] == "Update"),
		"rows": [
			{"row_no": r["row_no"], **r["row"], "action": r["action"], "errors": r["errors"]} for r in results
		],
	}


@frappe.whitelist()
def run_import(name, skip_errors=1):
	"""Create/update users for all valid rows and attach a credentials CSV."""
	require_admin()
	from frido_care_academy.api.users import upsert_user

	doc = frappe.get_doc("Academy User Import", name)
	results = check_rows(read_csv(doc.import_file))
	if any(r["errors"] for r in results) and not int(skip_errors):
		frappe.throw(_("Fix the rows with errors first, or choose to skip them."))

	# Managers first, so their codes resolve when their team rows run
	manager_codes = {normalise_code(r["row"].get("manager_code")) for r in results}
	results.sort(key=lambda r: 0 if r["row"]["employee_code"] in manager_codes else 1)

	created = updated = 0
	creds = []
	for r in results:
		if r["errors"]:
			continue
		frappe.db.savepoint("academy_import_row")
		try:
			res = upsert_user(r["row"])
			r["user"] = res["user"]
			if res["action"] == "Create":
				created += 1
			else:
				updated += 1
			if res["password"]:
				creds.append([res["employee_code"], r["row"].get("full_name"), r["row"].get("academy_region") or "", res["password"]])
			r["message"] = res["action"] + "d"
		except Exception as e:
			frappe.db.rollback(save_point="academy_import_row")
			r["errors"].append(str(e)[:200])
			frappe.clear_messages()

	results.sort(key=lambda r: r["row_no"])
	_fill_rows(doc, results, done=True)
	doc.created_count, doc.updated_count = created, updated
	doc.error_rows = sum(1 for r in results if r["errors"])
	doc.status = "Imported"

	if creds:
		out = io.StringIO()
		w = csv.writer(out)
		w.writerow(["employee_code", "full_name", "region", "temporary_password", "login_url"])
		url = frappe.utils.get_url("/login")
		for c in creds:
			w.writerow(c + [url])
		f = save_file(
			f"academy-credentials-{doc.name}.csv",
			out.getvalue().encode(),
			"Academy User Import",
			doc.name,
			is_private=1,
		)
		doc.credentials_file = f.file_url

	doc.save(ignore_permissions=True)
	audit("Bulk import", "Academy User Import", doc.name, {"created": created, "updated": updated})
	return {
		"created": created,
		"updated": updated,
		"errors": doc.error_rows,
		"credentials_file": doc.credentials_file,
	}


@frappe.whitelist()
def list_imports():
	require_admin()
	return frappe.get_all(
		"Academy User Import",
		fields=["name", "status", "total_rows", "created_count", "updated_count", "error_rows", "credentials_file", "owner", "creation"],
		order_by="creation desc",
		limit=100,
	)
