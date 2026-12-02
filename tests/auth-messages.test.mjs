// Run: tsx --test tests/auth-messages.test.mjs — what log-in and sign-up errors tell people.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as ns from "../lib/auth-messages.ts";
const { explainAuthError } = ns.default ?? ns;

test("a correct password on an unconfirmed email is not called a wrong password", () => {
  const x = explainAuthError("email_not_confirmed", "Email not confirmed", "signin");
  assert.equal(x.kind, "unconfirmed"); assert.doesNotMatch(x.text, /don't match/);
});
test("Supabase's rate limit is reported as a wait, not a wrong password", () => {
  assert.equal(explainAuthError("over_request_rate_limit", "Request rate limit reached", "signin").kind, "rate");
  assert.equal(explainAuthError("", "For security purposes, you can only request this after 30 seconds. Too many requests (429)", "signin").kind, "rate");
});
test("only real mismatches say the password is wrong", () => {
  assert.equal(explainAuthError("invalid_credentials", "Invalid login credentials", "signin").kind, "invalid");
  assert.equal(explainAuthError("", "Invalid login credentials", "signin").kind, "invalid");
  assert.equal(explainAuthError("unexpected_failure", "Database error querying schema", "signin").kind, "service");
  assert.equal(explainAuthError("", "Something odd", "signin").kind, "other");
});
test("sign-up: existing email, weak password, network", () => {
  assert.equal(explainAuthError("user_already_exists", "User already registered", "signup").kind, "exists");
  assert.equal(explainAuthError("weak_password", "Password should be at least 8 characters", "signup").kind, "weak");
  assert.equal(explainAuthError("", "Failed to fetch", "signup").kind, "network");
});
test("a Supabase timeout ('{}') is explained, not shown as {}", () => {
  const x = explainAuthError("", "{}", "signup", 504);
  assert.equal(x.kind, "service"); assert.doesNotMatch(x.text, /\{\}/);
  assert.equal(explainAuthError("unexpected_failure", "Error sending confirmation email", "signup", 500).kind, "service");
  assert.equal(explainAuthError("", "{}", "signin").kind, "service");
});
