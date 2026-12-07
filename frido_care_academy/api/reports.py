"""Reports for the HO Control Room. Every report respects the date range.

Completion = LMS Enrollment.progress >= 100 (Frappe LMS maintains progress).
Overdue   = mandatory assignment, due date passed, enrolment not complete.
"""

import frappe
from frappe.utils import add_days, getdate, nowdate

from frido_care_academy.api.common import parse_json, require_admin


def _range(from_date=None, to_date=None):
	to_d = getdate(to_date or nowdate())
	from_d = getdate(from_date or add_days(to_d, -29))
	return str(from_d), str(add_days(to_d, 1))  # [from, to+1)


LEARNER_FILTER = "u.enabled = 1 and ifnull(u.employee_code, '') != '' and u.academy_user_type in ('Learner', 'Trainer')"


@frappe.whitelist()
def overview(from_date=None, to_date=None):
	require_admin()
	f, t = _range(from_date, to_date)
	v = {"f": f, "t": t}
	one = lambda q: frappe.db.sql(q, v)[0][0] or 0  # noqa: E731
	data = {
		"active_learners": one(f"select count(*) from `tabUser` u where {LEARNER_FILTER}"),
		"logged_in": one(
			f"select count(*) from `tabUser` u where {LEARNER_FILTER} and u.last_login >= %(f)s and u.last_login < %(t)s"
		),
		"completions": one(
			"select count(*) from `tabLMS Enrollment` e where e.progress >= 100 and e.modified >= %(f)s and e.modified < %(t)s"
		),
		"avg_quiz": one(
			"select round(avg(percentage)) from `tabLMS Quiz Submission` where creation >= %(f)s and creation < %(t)s"
		),
		"overdue": len(overdue_rows()),
		"never_logged_in": one(f"select count(*) from `tabUser` u where {LEARNER_FILTER} and u.last_login is null"),
	}
	data["completions_by_day"] = frappe.db.sql(
		"""select date(e.modified) as day, count(*) as n from `tabLMS Enrollment` e
		where e.progress >= 100 and e.modified >= %(f)s and e.modified < %(t)s
		group by date(e.modified) order by day""",
		v,
		as_dict=True,
	)
	data["by_region"] = by_region(from_date, to_date, _skip_check=True)
	data["funnel"] = frappe.db.sql(
		"""select count(*) as enrolled,
			sum(case when e.progress > 0 then 1 else 0 end) as started,
			sum(case when e.progress >= 100 then 1 else 0 end) as completed
		from `tabLMS Enrollment` e join `tabUser` u on u.name = e.member
		where u.enabled = 1 and ifnull(u.employee_code, '') != ''""",
		as_dict=True,
	)[0]
	return data


@frappe.whitelist()
def by_learner(from_date=None, to_date=None, filters=None):
	require_admin()
	filters = parse_json(filters)
	f, t = _range(from_date, to_date)
	v = {"f": f, "t": t}
	cond = ""
	if filters.get("region"):
		cond += " and u.academy_region = %(region)s"
		v["region"] = filters["region"]
	if filters.get("course"):
		cond += " and exists(select 1 from `tabLMS Enrollment` x where x.member = u.name and x.course = %(course)s)"
		v["course"] = filters["course"]
	return frappe.db.sql(
		f"""select u.name as user, u.employee_code, u.full_name, u.academy_region as region,
			u.academy_area as area, u.academy_designation as designation, m.full_name as manager,
			u.last_login,
			count(e.name) as assigned,
			sum(case when e.progress >= 100 then 1 else 0 end) as completed,
			round(ifnull(avg(e.progress), 0)) as avg_progress,
			(select round(avg(q.percentage)) from `tabLMS Quiz Submission` q
				where q.member = u.name and q.creation >= %(f)s and q.creation < %(t)s) as avg_quiz,
			(select count(*) from `tabLMS Course Progress` p where p.member = u.name and p.status = 'Complete'
				and p.modified >= %(f)s and p.modified < %(t)s) as lessons_done_in_period
		from `tabUser` u
		left join `tabUser` m on m.name = u.academy_manager
		left join `tabLMS Enrollment` e on e.member = u.name
		where {LEARNER_FILTER} {cond}
		group by u.name order by avg_progress asc""",
		v,
		as_dict=True,
	)


@frappe.whitelist()
def by_course(from_date=None, to_date=None):
	require_admin()
	f, t = _range(from_date, to_date)
	return frappe.db.sql(
		f"""select c.name as course, c.title, c.published,
			count(e.name) as enrolled,
			sum(case when e.progress > 0 then 1 else 0 end) as started,
			sum(case when e.progress >= 100 then 1 else 0 end) as completed,
			round(100 * sum(case when e.progress >= 100 then 1 else 0 end) / nullif(count(e.name), 0)) as completion_pct,
			(select round(avg(q.percentage)) from `tabLMS Quiz Submission` q
				where q.course = c.name and q.creation >= %(f)s and q.creation < %(t)s) as avg_quiz,
			sum(case when e.progress >= 100 and e.modified >= %(f)s and e.modified < %(t)s then 1 else 0 end) as completed_in_period
		from `tabLMS Course` c
		left join `tabLMS Enrollment` e on e.course = c.name
			and e.member in (select u.name from `tabUser` u where {LEARNER_FILTER})
		group by c.name order by enrolled desc""",
		{"f": f, "t": t},
		as_dict=True,
	)


@frappe.whitelist()
def by_region(from_date=None, to_date=None, _skip_check=False):
	if not _skip_check:
		require_admin()
	f, t = _range(from_date, to_date)
	return frappe.db.sql(
		f"""select ifnull(u.academy_region, 'Unassigned') as region,
			count(distinct u.name) as learners,
			count(distinct case when u.last_login >= %(f)s and u.last_login < %(t)s then u.name end) as active,
			count(e.name) as enrolled,
			sum(case when e.progress >= 100 then 1 else 0 end) as completed,
			round(100 * sum(case when e.progress >= 100 then 1 else 0 end) / nullif(count(e.name), 0)) as completion_pct,
			round(avg(e.progress)) as avg_progress
		from `tabUser` u left join `tabLMS Enrollment` e on e.member = u.name
		where {LEARNER_FILTER}
		group by u.academy_region order by completion_pct asc""",
		{"f": f, "t": t},
		as_dict=True,
	)


def overdue_rows():
	today = nowdate()
	rows = []
	for asg in frappe.get_all(
		"Academy Course Assignment",
		filters={"is_active": 1, "mandatory": 1, "due_date": ["<", today]},
		fields=["name", "course", "course_title", "due_date", "target_type", "target_region", "target_designation", "target_user"],
	):
		from frido_care_academy.api.assignments import matching_users

		users = matching_users(frappe._dict(asg))
		if not users:
			continue
		for r in frappe.db.sql(
			"""select u.name as user, u.employee_code, u.full_name, u.academy_region as region,
				m.full_name as manager, ifnull(e.progress, 0) as progress, u.last_login
			from `tabUser` u
			left join `tabUser` m on m.name = u.academy_manager
			left join `tabLMS Enrollment` e on e.member = u.name and e.course = %(course)s
			where u.name in %(users)s and ifnull(e.progress, 0) < 100""",
			{"course": asg.course, "users": tuple(users)},
			as_dict=True,
		):
			r.update({"course": asg.course, "course_title": asg.course_title, "due_date": asg.due_date})
			r["days_overdue"] = (getdate(today) - getdate(asg.due_date)).days
			rows.append(r)
	return rows


@frappe.whitelist()
def overdue():
	require_admin()
	return sorted(overdue_rows(), key=lambda r: -r["days_overdue"])


@frappe.whitelist()
def quiz_items(from_date=None, to_date=None, quiz=None):
	require_admin()
	f, t = _range(from_date, to_date)
	v = {"f": f, "t": t}
	cond = ""
	if quiz:
		cond = " and s.quiz = %(quiz)s"
		v["quiz"] = quiz
	return frappe.db.sql(
		f"""select s.quiz_title as quiz, s.course, r.question_name, left(r.question, 160) as question,
			count(*) as attempts,
			round(100 * sum(r.is_correct) / count(*)) as pct_correct
		from `tabLMS Quiz Result` r join `tabLMS Quiz Submission` s on s.name = r.parent
		where s.creation >= %(f)s and s.creation < %(t)s {cond}
		group by s.quiz, r.question_name order by pct_correct asc""",
		v,
		as_dict=True,
	)


@frappe.whitelist()
def audit_log(limit=300):
	require_admin()
	return frappe.get_all(
		"Academy Audit Log",
		fields=["actor", "action", "target_type", "target_name", "creation"],
		order_by="creation desc",
		limit=int(limit),
	)
