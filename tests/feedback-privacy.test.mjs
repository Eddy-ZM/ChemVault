import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../scripts/forms-feedback.js", import.meta.url), "utf8");
const first = "CVF-20261215-SAMPLE1";
const second = "CVF-20261215-SAMPLE2";
const flush = () => new Promise(resolve => setImmediate(resolve));

function page(suffix, respond) {
  const field = (value = "") => ({
    value, dataset: {}, hidden: true,
    addEventListener(name, callback) { this[name] = callback; },
    focus() { this.focused = true; },
  });
  const type = Object.assign(field("feedback"), { options: [] });
  const message = field("My original question"), ticket = field(), status = field(), submit = field();
  const state = field(), panel = field(), lookup = field(), source = field();
  const fields = {
    "[name='message']": message, "[name='type']": type, "[name='source_url']": source,
    "[data-feedback-status]": status, "[data-feedback-submit]": submit,
    "[name='ticket']": ticket, "[data-ticket-lookup-submit]": lookup,
  };
  const form = () => Object.assign(field(), {
    querySelector: key => fields[key],
    reset() { message.value = ""; },
  });
  const feedbackForm = form(), ticketForm = form();
  const elements = {
    "[data-feedback-form]": feedbackForm, "[data-feedback-heading]": field(), "[data-feedback-intro]": field(),
    "[data-ticket-lookup-form]": ticketForm, "[data-ticket-status]": state, "[data-ticket-result]": panel,
  };
  const location = new URL("https://chemvault.science/pages/feedback" + suffix);
  const history = { state: {}, replaceState(_state, _unused, url) { location.href = new URL(url, location).href; } };
  const window = Object.assign(field(), { location, history });
  const requests = [];
  runInNewContext(script, {
    window, URL, URLSearchParams, AbortController, AbortSignal, crypto,
    document: { querySelector: key => elements[key], getElementById: () => field() },
    FormData: class { get(name) { return fields[`[name='${name}']`]?.value; } },
    fetch: async (url, options) => {
      requests.push({ url, options, page: location.href });
      return respond(requests.length);
    },
  });
  return {
    window, location, requests, message, status, state, panel, ticket, submit, lookup, feedbackForm,
    send: () => feedbackForm.submit({ preventDefault() {} }),
    find: () => ticketForm.submit({ preventDefault() {} }),
  };
}

const found = ticket => Response.json({ ok: true, ticket, submission: { trackingId: ticket, subject: "My request" } });
const saved = () => Response.json({ ok: true, submitted: true, stored: true, trackingId: first });

test("old bookmarks and new fragments clear the private key before same-origin lookup", async () => {
  for (const link of ["?type=account&ticket=" + first + "#ticket-lookup", "?type=account#ticket=" + first]) {
    const ui = page(link, () => found(first));
    await flush();
    assert.equal(ui.requests.length, 1);
    const { page: address, url, options } = ui.requests[0];
    assert(!address.includes(first));
    assert.equal(new URL(address).search, "?type=account");
    assert.equal(url, "/api/forms/lookup?ticket=" + first);
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert(options.signal);
    assert.equal(ui.state.dataset.state, "success");
    assert.equal(ui.panel.hidden, false);
    assert.match(ui.panel.innerHTML, /<dl class="forms-meta-grid">/);
    assert.match(ui.panel.innerHTML, /<dt>Created<\/dt><dd>/);
    assert.equal((ui.panel.innerHTML.match(/No replies/g) || []).length, 1);
  }
});

test("ambiguous links and invalid numbers never trigger a lookup", async () => {
  const ui = page("?ticket=" + first + "#ticket=" + second, () => found(first));
  assert.equal(ui.requests.length, 0);
  assert(!ui.location.href.includes("CVF-"));
  ui.ticket.value = "incomplete";
  ui.find();
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.state.dataset.state, "error");
  assert.equal(ui.ticket.value, "incomplete");
});

test("a saved link opens on the same page without clearing edits made during submission", async () => {
  let resolve;
  const delayed = new Promise(done => { resolve = done; });
  const ui = page("", n => n === 1 ? delayed : found(first));
  const send = ui.send();
  ui.message.value = "A follow-up";
  ui.feedbackForm.input();
  resolve(saved());
  await send;
  assert.match(ui.status.innerHTML, /href="#ticket=CVF-/);
  assert.match(ui.status.innerHTML, /not been sent/);
  ui.location.hash = "ticket=" + first;
  ui.window.hashchange();
  await flush();
  assert.equal(ui.state.dataset.state, "success");
  assert.equal(ui.message.value, "A follow-up");
  assert(!ui.location.href.includes(first));
});

test("a missing number, an unconfirmed save or a lost reply keeps the draft and retry key", async () => {
  const ui = page("", n => {
    if (n === 1) return Response.json({ ok: true, submitted: true, stored: true });
    if (n === 2) return Response.json({ ok: true, submitted: false, stored: true, trackingId: first });
    if (n === 3) throw new Error("offline");
    return saved();
  });
  for (let i = 0; i < 3; i++) {
    await ui.send();
    assert.equal(ui.status.dataset.state, "error");
    assert.equal(ui.message.value, "My original question");
    assert.equal(ui.submit.disabled, false);
  }
  await ui.send();
  assert.equal(ui.status.dataset.state, "success");
  assert.equal(ui.message.value, "");
  assert.equal(new Set(ui.requests.map(r => r.options.headers["Idempotency-Key"])).size, 1);
});

test("typing clears the previous result and ignores a delayed or mismatched reply", async () => {
  let resolve;
  const delayed = new Promise(done => { resolve = done; });
  const ui = page("", n => n === 1 ? delayed : found(first));
  ui.ticket.value = first;
  ui.find();
  ui.ticket.value = second;
  ui.ticket.input();
  assert.equal(ui.lookup.disabled, false);
  ui.find();
  await flush();
  resolve(found(first));
  await flush();
  assert.equal(ui.panel.hidden, true);
  assert.equal(ui.state.dataset.state, "error");
  assert.equal(ui.ticket.value, second);
});
