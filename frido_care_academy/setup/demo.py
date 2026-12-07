"""Demo data for a dev/test site. NEVER run on production.

bench --site academy.localhost execute frido_care_academy.setup.demo.create_demo
"""

import json

import frappe

from frido_care_academy.api.assignments import sync_assignment

DEMO_PASSWORD = "Frido@2026"
REGIONS = [("West", "West"), ("North", "North"), ("South", "South"), ("East", "East"), ("HO", "HO")]

USERS = [
	# code, name, type, region, designation, extra roles
	("SA001", "Super Admin", "HO Admin", "HO", "Founder's Office", ["System Manager"]),
	("HO001", "HO Admin Demo", "HO Admin", "HO", "Training Manager", []),
	("TR001", "Trainer Demo", "Trainer", "HO", "Frido Care Trainer", []),
	("GT001", "Ramesh Patil", "Learner", "West", "Sales Executive", []),
	("GT002", "Sunita Rao", "Learner", "South", "Sales Executive", []),
	("GT003", "Aman Verma", "Learner", "North", "Area Sales Manager", []),
]


def _blocks(*blocks):
	return json.dumps({"time": 1765100000000, "blocks": list(blocks), "version": "2.29.0"})


def _p(text, i):
	return {"id": f"p{i}", "type": "paragraph", "data": {"text": text}}


def _h(text, i, level=2):
	return {"id": f"h{i}", "type": "header", "data": {"text": text, "level": level}}


def create_demo():
	if not frappe.conf.developer_mode and not frappe.flags.in_test:
		frappe.throw("Demo data is only for dev sites (developer_mode = 1).")
	frappe.flags.mute_emails = True

	for name, zone in REGIONS:
		if not frappe.db.exists("Academy Region", name):
			frappe.get_doc({"doctype": "Academy Region", "region_name": name, "zone": zone}).insert()

	from frido_care_academy.constants import USER_TYPE_ROLES

	for code, full_name, utype, region, desig, extra in USERS:
		email = f"{code.lower()}@academy.frido.local"
		if frappe.db.exists("User", email):
			continue
		first, *rest = full_name.split()
		doc = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"employee_code": code,
				"first_name": first,
				"last_name": " ".join(rest) or None,
				"user_type": "Website User",
				"academy_user_type": utype,
				"academy_region": region,
				"academy_designation": desig,
				"send_welcome_email": 0,
				"new_password": DEMO_PASSWORD,
				"roles": [{"role": r} for r in USER_TYPE_ROLES[utype] + extra],
			}
		)
		doc.insert(ignore_permissions=True)

	course = create_course()
	if not frappe.db.exists("Academy Course Assignment", {"course": course.name}):
		asg = frappe.get_doc(
			{
				"doctype": "Academy Course Assignment",
				"course": course.name,
				"target_type": "All Learners",
				"mandatory": 1,
				"due_date": frappe.utils.add_days(frappe.utils.nowdate(), 14),
			}
		).insert()
		sync_assignment(asg.name)

	frappe.db.commit()
	print(f"Demo ready. Log in with SA001 / HO001 / TR001 / GT001, password {DEMO_PASSWORD}")


def create_course():
	title = "Frido Care Essentials (Demo)"
	if frappe.db.exists("LMS Course", {"title": title}):
		return frappe.get_doc("LMS Course", {"title": title})

	if not frappe.db.exists("LMS Category", "Frido Care Basics"):
		for cat in ["Frido Care Basics", "Frido Care Services", "Selling Frido Care", "Product Knowledge"]:
			if not frappe.db.exists("LMS Category", cat):
				frappe.get_doc({"doctype": "LMS Category", "category": cat}).insert()

	trainer = frappe.db.get_value("User", {"employee_code": "TR001"}, "name")
	course = frappe.get_doc(
		{
			"doctype": "LMS Course",
			"title": title,
			"category": "Frido Care Basics",
			"published": 1,
			"enable_certification": 1,
			"short_introduction": "Demo course: what Frido Care is, the services you'll enable and how to talk about them. Replace with real content.",
			"description": "<p>This is a <b>demo course</b> to test the Frido Care Academy flow end to end: lessons, a quiz and a certificate.</p>",
			"instructors": [{"instructor": trainer}],
			"card_gradient": "Yellow",
		}
	)
	course.insert(ignore_permissions=True)

	ch1 = _chapter(course, "Welcome to Frido Care")
	_lesson(
		course,
		ch1,
		"What is Frido Care?",
		_blocks(
			_h("What is Frido Care?", 1),
			_p("Frido Care is Frido's care network: assessments, protocols and products that solve everyday pain at home, at work and on the move.", 2),
			_p("<i>Demo text. Your trainer will replace this with the real lesson.</i>", 3),
		),
	)
	_lesson(
		course,
		ch1,
		"Your role as a field partner",
		_blocks(
			_h("Your role", 1),
			_p("You meet retailers, clinics and customers every day. In Frido Care you help them discover the right service and product.", 2),
		),
	)

	ch2 = _chapter(course, "Check your knowledge")
	quiz = _quiz()
	_lesson(course, ch2, "Quick quiz", _blocks({"id": "q1", "type": "quiz", "data": {"quiz": quiz.name}}))
	return course.reload()


def _chapter(course, title):
	ch = frappe.get_doc({"doctype": "Course Chapter", "course": course.name, "title": title}).insert(
		ignore_permissions=True
	)
	course.reload()
	course.append("chapters", {"chapter": ch.name})
	course.save(ignore_permissions=True)
	return ch


def _lesson(course, chapter, title, content):
	lesson = frappe.get_doc(
		{"doctype": "Course Lesson", "course": course.name, "chapter": chapter.name, "title": title, "content": content}
	).insert(ignore_permissions=True)
	chapter.reload()
	chapter.append("lessons", {"lesson": lesson.name})
	chapter.save(ignore_permissions=True)
	return lesson


def _quiz():
	title = "Frido Care basics check (Demo)"
	if frappe.db.exists("LMS Quiz", {"title": title}):
		return frappe.get_doc("LMS Quiz", {"title": title})
	qs = [
		("Frido Care is about…", "Solving everyday pain with care + products", True, "Only selling pillows", False),
		("Who do field partners help discover Frido Care?", "Retailers, clinics and customers", True, "Nobody", False),
		("Can you retake this quiz?", "Yes", True, "No", False),
	]
	quiz = frappe.get_doc({"doctype": "LMS Quiz", "title": title, "passing_percentage": 70, "total_marks": 15})
	for q, o1, c1, o2, c2 in qs:
		qd = frappe.get_doc(
			{
				"doctype": "LMS Question",
				"question": q,
				"type": "Choices",
				"option_1": o1,
				"is_correct_1": c1,
				"option_2": o2,
				"is_correct_2": c2,
			}
		).insert(ignore_permissions=True)
		quiz.append("questions", {"question": qd.name, "marks": 5})
	quiz.insert(ignore_permissions=True)
	return quiz
