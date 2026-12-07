"""bench --site <site> run-tests --app frido_care_academy"""

import frappe
from frappe.tests import IntegrationTestCase

from frido_care_academy.api import users
from frido_care_academy.constants import HO_ADMIN_ROLE


def make_user(code, utype="Learner", extra_roles=()):
	email = f"{code.lower()}@academy.frido.local"
	if frappe.db.exists("User", email):
		return email
	from frido_care_academy.constants import USER_TYPE_ROLES

	frappe.get_doc(
		{
			"doctype": "User",
			"email": email,
			"employee_code": code,
			"first_name": code,
			"academy_user_type": utype,
			"send_welcome_email": 0,
			"roles": [{"role": r} for r in USER_TYPE_ROLES[utype] + list(extra_roles)],
		}
	).insert(ignore_permissions=True)
	return email


class TestAcademy(IntegrationTestCase):
	def setUp(self):
		if not frappe.db.exists("Academy Region", "TestRegion"):
			frappe.get_doc({"doctype": "Academy Region", "region_name": "TestRegion"}).insert()
		self.ho = make_user("TESTHO1", "HO Admin")
		frappe.set_user(self.ho)

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_username_is_employee_code_and_synthetic_email(self):
		res = users.create_user({"employee_code": "tst101", "full_name": "Test One", "academy_region": "TestRegion"})
		u = frappe.get_doc("User", res["user"])
		self.assertEqual(u.username, "TST101")
		self.assertTrue(u.email.endswith("@academy.frido.local"))
		self.assertEqual(u.must_change_password, 1)
		self.assertTrue(res["password"])
		self.assertIn("LMS Student", frappe.get_roles(u.name))

	def test_ho_admin_cannot_create_admins(self):
		with self.assertRaises(frappe.PermissionError):
			users.create_user({"employee_code": "TST102", "full_name": "Nope", "academy_user_type": "HO Admin"})

	def test_ho_admin_cannot_grant_system_manager_via_user_doc(self):
		email = make_user("TST103")
		doc = frappe.get_doc("User", email)
		doc.append("roles", {"role": "System Manager"})
		with self.assertRaises(frappe.PermissionError):
			doc.save(ignore_permissions=True)

	def test_learner_cannot_call_admin_api(self):
		learner = make_user("TST104")
		frappe.set_user(learner)
		with self.assertRaises(frappe.PermissionError):
			users.list_users()

	def test_deactivate_and_reset(self):
		email = make_user("TST105")
		users.set_active(email, 0)
		self.assertEqual(frappe.db.get_value("User", email, "enabled"), 0)
		r = users.reset_password(email)
		self.assertEqual(len(r["password"]), 10)
		self.assertEqual(frappe.db.get_value("User", email, "must_change_password"), 1)

	def test_ho_admin_role_exists(self):
		self.assertTrue(frappe.db.exists("Role", HO_ADMIN_ROLE))
