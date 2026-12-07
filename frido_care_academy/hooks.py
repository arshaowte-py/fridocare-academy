app_name = "frido_care_academy"
app_title = "Frido Care Academy"
app_publisher = "Arcatron Mobility Pvt. Ltd."
app_description = "Frido Care Academy: LMS for Frido Care field partners, built on Frappe LMS"
app_email = "saiyed.a@myfrido.com"
app_license = "mit"

# Frappe LMS must be installed first; everything Frido lives in this app,
# the lms app stays untouched (upgrades = `bench update`).
required_apps = ["lms"]

# ---------------------------------------------------------------------------
# Install / migrate: settings, roles, custom fields are applied from code so a
# fresh site is identical to production. Nothing is clicked by hand.
# ---------------------------------------------------------------------------
after_install = "frido_care_academy.setup.install.after_install"
after_migrate = "frido_care_academy.setup.install.after_migrate"

# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
doc_events = {
	"User": {
		"before_insert": "frido_care_academy.overrides.user.before_validate",
		"before_validate": "frido_care_academy.overrides.user.before_validate",
		"validate": "frido_care_academy.overrides.user.validate",
	},
	"LMS Course": {
		"on_update": "frido_care_academy.api.assignments.on_course_update",
	},
}

on_session_creation = "frido_care_academy.auth.on_session_creation"
before_request = ["frido_care_academy.auth.before_request"]

# Frido theme is injected into the Frappe LMS single-page app at response time,
# so the lms app itself never needs to be forked.
after_request = [
	"frido_care_academy.auth.after_request",
	"frido_care_academy.theme.inject_theme",
]

# ---------------------------------------------------------------------------
# Website
# ---------------------------------------------------------------------------
website_route_rules = [
	{"from_route": "/academy-admin/<path:app_path>", "to_route": "academy-admin"},
]

website_redirects = [
	{"source": "/", "target": "/lms"},
	{"source": "/signup", "target": "/login"},
	{"source": "/new-sign-up", "target": "/login"},
]

# ---------------------------------------------------------------------------
# Scheduler: re-apply course assignments nightly so new joiners are enrolled
# ---------------------------------------------------------------------------
scheduler_events = {
	"cron": {
		"30 1 * * *": ["frido_care_academy.api.assignments.sync_all_assignments"],
	},
}
