import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { onRequest } from "../functions/_middleware.js";

const policy = readFileSync(new URL("../_headers", import.meta.url), "utf8")
  .match(/Content-Security-Policy:\s*(.+)/i)[1];
const html = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": policy,
  "cache-control": "public, max-age=0",
  "last-modified": "Thu, 01 Jan 1970 00:00:00 GMT",
  etag: '"old"',
  "x-robots-tag": "noindex"
};
const validators = { "if-none-match": '"old"', "if-modified-since": html["last-modified"] };
const request = (path, method = "GET") =>
  new Request("https://example.test" + path, { method, headers: { ...validators, accept: "text/html" } });

test("Public HTML gets a fresh 128-bit nonce without revalidating an old document", async () => {
  const seen = new Set();
  for (const [path, method, status] of [
    ["/", "GET", 200], ["/", "GET", 200], ["/workbench", "HEAD", 200],
    ["/pages/privacy.html", "GET", 200], ["/missing", "GET", 404]
  ]) {
    let calls = 0;
    const original = request(path, method);
    const response = await onRequest({
      request: original,
      next(input = original) {
        assert.equal(++calls, 1);
        assert.equal(input.url, original.url);
        assert.equal(input.method, method);
        assert.equal(input.headers.get("accept"), "text/html");
        for (const name of Object.keys(validators)) assert.equal(input.headers.has(name), false);
        return new Response(method === "HEAD" ? null : "content", { status, headers: html });
      }
    });
    assert.equal(original.headers.get("if-none-match"), '"old"');
    assert.equal(response.status, status);
    assert.equal(await response.text(), method === "HEAD" ? "" : "content");
    const header = response.headers.get("content-security-policy");
    const nonce = header.match(/script-src 'self' 'nonce-([A-Za-z0-9+/]{22}==)'/)[1];
    assert.equal(Buffer.from(nonce, "base64").length, 16);
    assert.ok(!seen.has(nonce));
    seen.add(nonce);
    assert.equal(header.replace(" 'nonce-" + nonce + "'", ""), policy);
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.has("etag"), false);
    assert.equal(response.headers.has("last-modified"), false);
  }
});

test("Assets keep validators and 304s, API and admin access remain separate", async () => {
  for (const [path, method, status] of [
    ["/cv/design.css", "GET", 304], ["/v1/worker.js", "HEAD", 304],
    ["/api", "GET", 200], ["/api/test", "GET", 200], ["/admin/login/", "GET", 200], ["/", "POST", 200]
  ]) {
    const original = request(path, method);
    const response = new Response(null, { status, headers: html });
    assert.equal(await onRequest({
      request: original,
      next(input = original) {
        assert.equal(input, original);
        return response;
      }
    }), response);
  }
  const denied = await onRequest({ request: request("/admin/"), env: {}, next: assert.fail });
  assert.equal(denied.status, 302);
  assert.equal(new URL(denied.headers.get("location")).pathname, "/admin/login/");
});

test("Never create an extra policy or override unsupported directives or response types", async () => {
  for (const [csp, status = 200, type = "text/html"] of [
    [null], ["script-src 'none'"], [policy + ", " + policy], [policy + "; script-src 'none'"],
    ["script-src 'self' 'nonce-existing'"], [policy, 304], [policy, 302], [policy, 200, "application/json"]
  ]) {
    const headers = new Headers({ "content-type": type });
    if (csp) headers.set("content-security-policy", csp);
    const response = new Response(null, { status, headers });
    assert.equal(await onRequest({ request: request("/"), next: () => response }), response);
  }
});
