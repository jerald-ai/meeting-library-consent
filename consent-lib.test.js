// Run: node --test consent
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authorizationId, friendlyError, isClaude, looksLikeEmail, redirectHost, returnUrl, tokenFromLink,
} from "./consent-lib.js";

test("reads a well-formed authorization id only", () => {
  assert.equal(authorizationId("https://x.app/oauth/consent?authorization_id=abc_123-XYZ"), "abc_123-XYZ");
  assert.equal(authorizationId("https://x.app/oauth/consent"), null);
  assert.equal(authorizationId("https://x.app/oauth/consent?authorization_id=<script>"), null);
});

test("return address keeps the request and drops the code", () => {
  assert.equal(
    returnUrl("https://x.app/oauth/consent?authorization_id=a1b2c3&code=zzz", "a1b2c3"),
    "https://x.app/oauth/consent?authorization_id=a1b2c3",
  );
});

test("shows where access goes", () => {
  assert.equal(redirectHost("https://claude.ai/api/mcp/auth_callback"), "claude.ai");
  assert.ok(isClaude("https://claude.ai/api/mcp/auth_callback"));
  assert.ok(!isClaude("http://localhost:3118/callback"));
  assert.equal(redirectHost("not a url"), "unknown");
});

test("email check", () => {
  assert.ok(looksLikeEmail("me@example.com"));
  assert.ok(!looksLikeEmail("me@example"));
});

test("takes the token from a pasted sign-in link of this project only", () => {
  const base = "https://proj.supabase.co";
  const token = "ab12".repeat(14);
  const link = `${base}/auth/v1/verify?token=${token}&type=magiclink&redirect_to=https%3A%2F%2Fx.app`;
  assert.equal(tokenFromLink(`  ${link}\n`, base), token);
  assert.equal(tokenFromLink(`https://www.google.com/url?q=${encodeURIComponent(link)}&sa=D`, base), token);
  assert.equal(tokenFromLink(link.replace("proj.", "evil."), base), null);
  assert.equal(tokenFromLink(link.replace("token=", "token=pkce_"), base), null);
  assert.equal(tokenFromLink(`${base}/other?token=${token}`, base), null);
  assert.equal(tokenFromLink("https://www.google.com/url", base), null);
  assert.equal(tokenFromLink("not a link", base), null);
});

test("errors in plain words", () => {
  assert.match(friendlyError({ code: "invalid_credentials" }), /Wrong email or password/);
  assert.match(friendlyError({ code: "over_email_send_rate_limit" }), /password/);
  assert.match(friendlyError({ code: "otp_expired" }), /already used/);
  assert.match(friendlyError({ message: "boom" }), /boom/);
});
