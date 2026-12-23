"use strict";

/**
 * Single source of truth for every auth form.
 * The `name` values below match what auth.controller.js reads from req.body:
 *   signup         -> username, fullName, email, password, role, occupation
 *   login          -> username, password            (passport-local default fields)
 *   reset-password -> username, password, new_password
 * Change a field here and every page that uses it changes with it.
 */

// Must match the allowed values of `role` in models/users.model.
const roles = [
  { value: "attendee", label: "Attendee", hint: "Register for events" },
  { value: "creator", label: "creator", hint: "Host events" },
];

const username = {
  name: "username",
  label: "Username",
  type: "text",
  autocomplete: "username",
  required: true,
};

// Optional: shown on the ticket. Existing accounts and anyone who skips it fall back to the username.
const fullName = {
  name: "fullName",
  label: "Full name",
  type: "text",
  autocomplete: "name",
  autocapitalize: "words",
  required: false,
  hint: "Shown on your ticket. We’ll use your username if you leave this blank.",
};

const email = {
  name: "email",
  label: "Email address",
  type: "email",
  autocomplete: "email",
  required: true,
};

const password = {
  name: "password",
  label: "Password",
  type: "password",
  autocomplete: "current-password",
  required: true,
};

const role = {
  name: "role",
  label: "I’m joining as",
  type: "choice",
  options: roles,
  default: "attendee",
  required: true,
};

// Not `required` here because the form can't make it depend on the role chosen above.
// The server enforces it for attendees (auth.controller registerUser).
const occupation = {
  name: "occupation",
  label: "Occupation",
  type: "text",
  autocomplete: "organization-title",
  autocapitalize: "words",
  required: false,
  hint: "Required for attendees. Shown on your ticket.",
};

const forms = {
  signup: {
    action: "/auth/signup",
    success: "/dashboard",
    submit: "Create account",
    busyLabel: "Creating account…",
    fields: [
      username,
      fullName,
      email,
      { ...password, autocomplete: "new-password", minlength: 8, hint: "Use at least 8 characters." },
      role,
      occupation,
    ],
  },
  login: {
    action: "/auth/login",
    success: "/dashboard",
    submit: "Log in",
    busyLabel: "Logging in…",
    fields: [username, password],
    extraLink: { href: "/reset-password", label: "Reset password" },
  },
  reset: {
    action: "/auth/reset-password",
    success: "/login?reset=1",
    submit: "Reset password",
    busyLabel: "Resetting password…",
    fields: [
      username,
      { ...password, label: "Current password" },
      {
        name: "new_password",
        label: "New password",
        type: "password",
        autocomplete: "new-password",
        minlength: 8,
        required: true,
        hint: "Use at least 8 characters.",
      },
    ],
  },
};

module.exports = { forms, roles };
