"""Single source of truth for Frido Care Academy roles and naming rules."""

HO_ADMIN_ROLE = "Academy HO Admin"

# Frido user type -> Frappe roles granted
USER_TYPE_ROLES = {
	"Learner": ["LMS Student"],
	"Trainer": ["LMS Student", "Course Creator", "Batch Evaluator"],
	"HO Admin": ["LMS Student", HO_ADMIN_ROLE, "Moderator"],
}
USER_TYPES = list(USER_TYPE_ROLES)

# Roles an HO Admin may hand out. Anything else needs a System Manager.
HO_GRANTABLE_ROLES = {"LMS Student", "Course Creator", "Batch Evaluator"}
HO_GRANTABLE_USER_TYPES = {"Learner", "Trainer"}

ADMIN_ROLES = ["System Manager", HO_ADMIN_ROLE]

# Field partners rarely have a work email; Frappe needs one, so each user gets
# a synthetic, non-deliverable address derived from the employee code.
SYNTHETIC_EMAIL_DOMAIN = "academy.frido.local"

ACADEMY_NAME = "Frido Care Academy"
