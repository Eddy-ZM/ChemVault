import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { products } from "../design/products.mjs";

const script = readFileSync(new URL("../scripts/forms-feedback.js", import.meta.url), "utf8");
const login = products.user.origin + "/login";

// Run the production form handler without a browser or any network requests.
function openForm(query) {
  const field = (value = "") => ({
    value, dataset: {},
    addEventListener(event, listener) { this[event] = listener; },
    setCustomValidity(message) { this.validation = message; },
    reportValidity() {},
  });
  const source = field();
  const type = field("feedback");
  type.options = ["feedback", "account", "bug"].map(value => ({
    value, set selected(selected) { if (selected) type.value = value; },
  }));
  const status = field(), button = field(), heading = field(), note = field();
  const controls = { "[name='source_url']": source, "[name='type']": type, "[data-feedback-status]": status, "[data-feedback-submit]": button };
  const form = Object.assign(field(), { querySelector: selector => controls[selector], reset() { source.value = ""; } });
  const nodes = { "[data-feedback-form]": form, "[data-feedback-heading]": heading, "[data-feedback-intro]": field() };
  const requests = [];
  const location = new URL(products.main.origin + "/pages/feedback?" + query);
  runInNewContext(script, {
    URL, URLSearchParams, crypto,
    window: { location },
    document: { querySelector: selector => nodes[selector], getElementById: () => note },
    FormData: class {
      get(name) { return controls[`[name='${name}']`]?.value; }
    },
    fetch: async (url, options) => {
      requests.push({ url, ...options, payload: JSON.parse(options.body) });
      return Response.json({ ok: true, stored: false });
    },
  });
  async function submit() {
    await form.submit({ preventDefault() {} });
    return requests.at(-1);
  }
  return { form, submit, status, source, type, heading, requests };
}

test("help uses a fixed source and approved product, preserving no URL, user or ticket data", async () => {
  for (const key of ["files", "main", "docs", "lab", "model", "notify"]) {
    const ui = openForm(`type=account&source=user-login&product=${key}&returnTo=private&ticket=secret`);
    assert.equal(ui.heading.textContent, "Sign-in help for " + products[key].label);
    assert.equal(ui.source.value, login);
    const { payload, referrerPolicy, body } = await ui.submit();
    assert.equal(referrerPolicy, "no-referrer");
    assert.equal(payload.source_url, login);
    assert.equal(payload.metadata.requested_product, key);
    assert.doesNotMatch(body, /private|secret|returnTo|pages\/feedback/);
  }
});

test("an unrelated or ambiguous source never pre-fills the feedback page or a supplied URL", async () => {
  for (const query of ["", "type=account", "type=bug&source=user-login&product=files", "type=account&source=user-login&source=x", "type=account&source=https://unknown.invalid/"]) {
    const ui = openForm(query);
    assert.equal(ui.source.value, "");
    const { payload, referrerPolicy } = await ui.submit();
    assert.equal(referrerPolicy, "no-referrer");
    assert.equal(payload.source_url, "");
    assert.equal(payload.metadata.requested_product, undefined);
  }
  const ui = openForm("type=account&source=user-login&product=constructor");
  assert.equal(ui.heading.textContent, "Sign-in help");
  assert.equal((await ui.submit()).payload.metadata.requested_product, undefined);
});

test("a changed category or cleared source drops product context, including on retry", async () => {
  const ui = openForm("type=account&source=user-login&product=files");
  ui.type.value = "bug";
  ui.type.change();
  assert.equal(ui.source.value, "");
  ui.type.value = "account";
  ui.type.change();
  assert.equal(ui.source.value, login);
  ui.source.value = "";
  ui.source.input();
  const one = await ui.submit();
  assert.equal(one.payload.source_url, "");
  assert.equal(one.payload.metadata.requested_product, undefined);
  assert.equal(ui.status.dataset.state, "error");
  const key = one.headers["Idempotency-Key"];
  assert.ok(key);
  assert.equal((await ui.submit()).headers["Idempotency-Key"], key);
  ui.form.input();
  assert.notEqual((await ui.submit()).headers["Idempotency-Key"], key);
});

test("user-entered source pages exclude query strings, fragments, credentials and the form itself", async () => {
  const ui = openForm("");
  ui.source.value = "https://person@example.invalid/";
  ui.source.input();
  await ui.submit();
  assert.equal(ui.requests.length, 0);
  assert.ok(ui.source.validation);
  ui.source.value = "https://docs.chemvault.science/guide/?private=1#hidden";
  ui.source.input();
  assert.equal((await ui.submit()).payload.source_url, "https://docs.chemvault.science/guide/");
  ui.source.value = "https://chemvault.science/pages/feedback?ticket=secret";
  ui.source.input();
  assert.equal((await ui.submit()).payload.source_url, "");
});
