"""Idempotent site set-up for Frido Care Academy. Runs after install and every migrate."""

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

from frido_care_academy.constants import ACADEMY_NAME, HO_ADMIN_ROLE, USER_TYPES


def after_install():
	apply_all()


def after_migrate():
	apply_all()


def apply_all():
	create_roles()
	create_user_fields()
	apply_system_settings()
	apply_website_settings()
	apply_lms_settings()
	clear_lms_demo_data()
	frappe.db.commit()


# ---------------------------------------------------------------------------


def create_roles():
	if not frappe.db.exists("Role", HO_ADMIN_ROLE):
		frappe.get_doc(
			{"doctype": "Role", "role_name": HO_ADMIN_ROLE, "desk_access": 0, "home_page": "/academy-admin"}
		).insert(ignore_permissions=True)


def create_user_fields():
	create_custom_fields(
		{
			"User": [
				{
					"fieldname": "academy_section",
					"fieldtype": "Section Break",
					"label": ACADEMY_NAME,
					"insert_after": "username",
					"collapsible": 0,
				},
				{
					"fieldname": "employee_code",
					"fieldtype": "Data",
					"label": "Employee Code",
					"insert_after": "academy_section",
					"unique": 1,
					"search_index": 1,
					"in_standard_filter": 1,
				},
				{
					"fieldname": "academy_user_type",
					"fieldtype": "Select",
					"label": "Academy User Type",
					"options": "\n" + "\n".join(USER_TYPES),
					"insert_after": "employee_code",
				},
				{
					"fieldname": "academy_region",
					"fieldtype": "Link",
					"label": "Region",
					"options": "Academy Region",
					"insert_after": "academy_user_type",
					"in_standard_filter": 1,
				},
				{
					"fieldname": "academy_col_1",
					"fieldtype": "Column Break",
					"insert_after": "academy_region",
				},
				{
					"fieldname": "academy_area",
					"fieldtype": "Data",
					"label": "Area / City",
					"insert_after": "academy_col_1",
				},
				{
					"fieldname": "academy_designation",
					"fieldtype": "Data",
					"label": "Designation",
					"insert_after": "academy_area",
				},
				{
					"fieldname": "academy_manager",
					"fieldtype": "Link",
					"label": "Reporting Manager",
					"options": "User",
					"insert_after": "academy_designation",
				},
				{
					"fieldname": "distributor_name",
					"fieldtype": "Data",
					"label": "Distributor / Partner",
					"insert_after": "academy_manager",
				},
				{
					"fieldname": "must_change_password",
					"fieldtype": "Check",
					"label": "Must Change Password",
					"insert_after": "distributor_name",
					"default": "0",
				},
			]
		},
		update=True,
	)


def apply_system_settings():
	ss = frappe.get_single("System Settings")
	ss.allow_login_using_user_name = 1
	ss.enable_password_policy = 1
	ss.minimum_password_score = 2
	ss.time_zone = "Asia/Kolkata"
	ss.country = ss.country or "India"
	ss.language = ss.language or "en"
	ss.date_format = "dd-mm-yyyy"
	ss.number_format = "#,##,###.##"
	ss.currency = ss.currency or "INR"
	ss.flags.ignore_mandatory = True
	ss.save(ignore_permissions=True)


def apply_website_settings():
	ws = frappe.get_single("Website Settings")
	ws.app_name = ACADEMY_NAME
	ws.home_page = "lms"
	ws.disable_signup = 1
	ws.favicon = ws.favicon or "/assets/frido_care_academy/images/favicon.png"
	# Frido Care logo (dark, for light backgrounds) shows in the LMS sidebar/header.
	# Change it any time in Website Settings > Banner Image.
	ws.banner_image = ws.banner_image or "/assets/frido_care_academy/images/frido-care-logo-dark.png"
	ws.save(ignore_permissions=True)


def apply_lms_settings():
	ls = frappe.get_single("LMS Settings")
	# Closed, internal academy: no public pages, no signup, no paid content
	ls.disable_signup = 1
	ls.allow_guest_access = 0
	ls.jobs = 0
	ls.allow_job_posting = 0
	ls.statistics = 0
	ls.certified_members = 0
	ls.courses = 1
	ls.batches = 1
	ls.notifications = 1
	ls.persona_captured = 1  # skip the "tell us about yourself" survey
	ls.default_currency = ls.default_currency or "INR"
	ls.flags.ignore_mandatory = True
	ls.save(ignore_permissions=True)


def clear_lms_demo_data():
	"""Frappe LMS ships a demo course, batch and users. Remove them: this is a private academy."""
	if not frappe.db.get_single_value("LMS Settings", "demo_data_present"):
		return
	try:
		from lms.lms.api import clear_demo_data

		frappe.set_user("Administrator")
		clear_demo_data()
	except Exception:
		frappe.log_error(title="Frido Care Academy: could not clear LMS demo data")
