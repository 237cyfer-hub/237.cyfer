import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const migration = readFileSync(join(process.cwd(), "supabase", "migrations", "0013_organization_team_invitations.sql"), "utf8");

test("team invitation records are RLS enabled and not directly accessible by client roles", () => {
  assert.match(migration, /alter table public\.organization_invites enable row level security/i);
  assert.match(migration, /revoke all on public\.organization_invites from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.organization_invites to service_role/i);
});

test("creating invitations checks the authenticated manager, serializes seat use, and enforces the active plan seat count", () => {
  assert.match(migration, /create or replace function public\.create_organization_invite/i);
  assert.match(migration, /auth\.uid\(\)/i);
  assert.match(migration, /user_can_manage_org\(p_organization_id\)/i);
  assert.match(migration, /from public\.organizations where id = p_organization_id for update/i);
  assert.match(migration, /seat_usage >= seat_limit/i);
  assert.match(migration, /unique index organization_invites_one_pending_email/i);
});

test("accepting an invitation requires a confirmed matching email and consumes the one-time invite", () => {
  assert.match(migration, /email_confirmed_at is not null/i);
  assert.match(migration, /invite_row\.email <> actor_email/i);
  assert.match(migration, /accepted_at = now\(\), accepted_by = actor/i);
  assert.match(migration, /expires_at > now\(\)/i);
});

test("team removal cannot remove the owner or the acting user", () => {
  assert.match(migration, /actor = p_user_id/i);
  assert.match(migration, /member_role = 'owner'/i);
});
