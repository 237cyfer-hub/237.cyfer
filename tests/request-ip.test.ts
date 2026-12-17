import assert from "node:assert/strict";
import test from "node:test";
import { resolveTrustedClientIp, trustedClientIpFromRequest } from "../src/lib/request-ip.ts";

test("prefers the Vercel client IP and validates it", () => {
  assert.equal(resolveTrustedClientIp("203.0.113.7", "192.0.2.9"), "203.0.113.7");
  assert.equal(resolveTrustedClientIp("not-an-ip", "192.0.2.9"), "192.0.2.9");
  assert.equal(resolveTrustedClientIp("203.0.113.7, 192.0.2.9", "192.0.2.9"), "192.0.2.9");
});

test("does not use the client-controlled X-Forwarded-For header", () => {
  const request = new Request("https://cyfer.example/api", {
    headers: { "x-forwarded-for": "198.51.100.66" },
  });
  assert.equal(trustedClientIpFromRequest(request), null);
});

test("reads the trusted platform header before its real-IP fallback", () => {
  const request = new Request("https://cyfer.example/api", {
    headers: {
      "x-vercel-forwarded-for": "203.0.113.21",
      "x-real-ip": "192.0.2.8",
      "x-forwarded-for": "198.51.100.66",
    },
  });
  assert.equal(trustedClientIpFromRequest(request), "203.0.113.21");
});
