"""Session rules: first-login password change, and where each role lands."""

import frappe

from frido_care_academy.constants import HO_ADMIN_ROLE

CHANGE_PW_PATH = "/academy-change-password"
CACHE_KEY = "academy_must_change_password"

# Paths a user with a temporary password may still open
_ALLOWED_PREFIXES = (
	CHANGE_PW_PATH,
	"/api/method/login",
	"/api/method/logout",
	"/api/method/frido_care_academy.api.account.",
	"/api/method/frappe.auth.get_logged_user",
	"/assets/",
	"/files/",
	"/login",
	"/website_script.js",
)


def must_change(user: str) -> bool:
	if not user or user in ("Guest", "Administrator"):
		return False
	cached = frappe.cache.hget(CACHE_KEY, user)
	if cached is None:
		cached = 1 if frappe.db.get_value("User", user, "must_change_password") else 0
		frappe.cache.hset(CACHE_KEY, user, cached)
	return bool(int(cached))


def clear_cache(user: str):
	frappe.cache.hdel(CACHE_KEY, user)


def landing_page(user: str) -> str:
	roles = set(frappe.get_roles(user))
	if HO_ADMIN_ROLE in roles:
		return "/academy-admin"
	return "/lms"


def on_session_creation(login_manager):
	# Frappe sets home_page *after* this hook, so use its redirect_after_login
	# mechanism instead: it is returned to the client as `redirect_to`.
	user = login_manager.user
	if user in ("Administrator", "Guest"):
		return
	clear_cache(user)
	target = CHANGE_PW_PATH if must_change(user) else landing_page(user)
	frappe.cache.hset("redirect_after_login", user, target)


def _held(path: str) -> bool:
	user = getattr(frappe.session, "user", None)
	if not user or user == "Guest" or path.startswith(_ALLOWED_PREFIXES):
		return False
	return must_change(user)


def before_request():
	"""API calls from a user with a temporary password are refused."""
	path = frappe.request.path or "/"
	if path.startswith("/api/") and _held(path):
		frappe.throw("Please change your temporary password first.", frappe.PermissionError)


def after_request(response, request):
	"""Pages (e.g. /lms, /academy-admin, /app) redirect to the change-password page."""
	try:
		path = request.path or "/"
		if path.startswith("/api/") or not _held(path):
			return
		response.status_code = 302
		response.headers["Location"] = CHANGE_PW_PATH
		response.set_data(b"")
	except Exception:
		frappe.logger("frido_care_academy").exception("password guard failed")
