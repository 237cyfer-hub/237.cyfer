import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const workflow = readFileSync(join(process.cwd(), ".github", "workflows", "ci.yml"), "utf8");

test("CI runs on pushes, pull requests, and manual dispatch with read-only repository permission", () => {
  assert.match(workflow, /^on:\s*\n\s+push:\s*\n\s+pull_request:\s*\n\s+workflow_dispatch:/m);
  assert.match(workflow, /permissions:\s*\n\s+contents:\s+read/);
});

test("CI pins every external action to a full commit SHA", () => {
  const actions = [...workflow.matchAll(/^\s+uses:\s+([^\s#]+)(?:\s+#.*)?$/gm)].map(match => match[1]);
  assert.equal(actions.length, 3);
  assert.ok(actions.every(reference => /^[^@]+@[0-9a-f]{40}$/.test(reference)), actions.join("\n"));
});

test("CI uses the pnpm version verified by the local frozen install", () => {
  assert.match(workflow, /version: 10\.32\.0/);
});

test("CI verifies dependency lockfile, types, lint, tests, and production build", () => {
  assert.match(workflow, /pnpm install --frozen-lockfile/);
  assert.match(workflow, /pnpm audit --audit-level moderate/);
  assert.match(workflow, /run: pnpm typecheck/);
  assert.match(workflow, /run: pnpm lint/);
  assert.match(workflow, /image: postgres:17/);
  assert.match(workflow, /supabase\/test\/bootstrap\.sql/);
  assert.match(workflow, /for migration in supabase\/migrations\/\*\.sql/);
  assert.match(workflow, /supabase\/test\/assertions\.sql/);
  assert.match(workflow, /run: pnpm test/);
  assert.match(workflow, /run: pnpm build/);
});
