import assert from "node:assert/strict";
import test from "node:test";
import { createInviteToken, hashInviteToken, isInviteToken } from "../src/lib/team/invite-token.ts";

test("team invitation tokens are high entropy, fixed format, and stored as one-way hashes", () => {
  const first = createInviteToken();
  const second = createInviteToken();
  assert.equal(isInviteToken(first.token), true);
  assert.equal(first.token.length, 64);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashInviteToken(first.token));
  assert.notEqual(first.tokenHash, first.token);
});

test("invitation hash rejects malformed or short bearer tokens", () => {
  assert.equal(isInviteToken("short"), false);
  assert.throws(() => hashInviteToken("short"), /Invalid invitation token/);
});
