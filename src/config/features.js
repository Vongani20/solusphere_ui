// Modules shown in this release. The other pages stay in the code base, so a module comes
// back by adding its path here. Hidden pages redirect to the home page.
export const ENABLED_MODULES = [
  "/dashboard", // home
  "/birthdays",
  "/helpdesk",
  "/user-chat", // direct chat and group calls
  "/meetings",
  "/profile", // account, password, photo, birth date
  "/update-password",
  "/admin", // admins only
];

// Links to outside tools (Xero, ESS, Rewarded) in the menu and on the home page.
export const SHOW_EXTERNAL_TOOLS = false;

export function isEnabled(path) {
  return ENABLED_MODULES.includes(path);
}
