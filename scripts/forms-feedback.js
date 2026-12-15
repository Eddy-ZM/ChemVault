(function () {
  const feedbackForm = document.querySelector("[data-feedback-form]");
  const ticketForm = document.querySelector("[data-ticket-lookup-form]");

  if (feedbackForm) initFeedbackForm(feedbackForm);
  if (ticketForm) initTicketLookup(ticketForm);

  function initFeedbackForm(form) {
    const submitButton = form.querySelector("[data-feedback-submit]");
    const status = form.querySelector("[data-feedback-status]");
    const sourceInput = form.querySelector("[name='source_url']");
    const typeInput = form.querySelector("[name='type']");
    const heading = document.querySelector("[data-feedback-heading]");
    const intro = document.querySelector("[data-feedback-intro]");
    const note = document.getElementById("feedback-source-note");
    const defaultNote = note.textContent;
    const params = new URLSearchParams(window.location.search);
    const single = (key) => params.getAll(key).length === 1 ? params.get(key) : null;
    const initialType = single("type");
    const initialOption = [...typeInput.options].find((entry) => entry.value === initialType);
    if (initialOption) initialOption.defaultSelected = initialOption.selected = true;

    // Context hints only. Never accept a return URL or a source URL from the query.
    const fromLogin = initialType === "account" && single("source") === "user-login";
    const loginPage = "https://user.chemvault.science/login";
    const products = new Map([
      ["files", "Files"], ["docs", "Docs"], ["main", "ChemVault"],
      ["model", "Molecule Studio"], ["lab", "Lab"], ["notify", "Notifications"]
    ]);
    const product = fromLogin && products.has(single("product")) ? single("product") : "";
    let sourceEdited = false;
    // Keep one key for an unchanged draft if a response is lost after storage.
    let requestKey = "";
    form.addEventListener("input", () => { requestKey = ""; });

    function updateContext() {
      const account = typeInput.value === "account";
      const signIn = account && fromLogin;
      if (!sourceEdited) sourceInput.value = signIn ? loginPage : "";
      heading.textContent = signIn ? "Sign-in help" + (product ? " for " + products.get(product) : "")
        : account ? "Account support" : "Feedback and support";
      document.title = heading.textContent + " · ChemVault";
      intro.textContent = signIn
        ? "Ask the ChemVault team for help. This form cannot reset your password."
        : "Report a problem or ask the ChemVault team a question.";
      note.textContent = signIn && !sourceEdited
        ? "Clear this field to omit the sign-in page" + (product ? " and product" : "") + " from the request."
        : defaultNote;
    }

    sourceInput.addEventListener("input", () => {
      sourceEdited = true;
      sourceInput.setCustomValidity("");
      note.textContent = defaultNote;
    });
    typeInput.addEventListener("change", updateContext);
    updateContext();

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitButton.disabled) return;
      const source = publicPage(sourceInput.value);
      if (source === null) {
        sourceInput.setCustomValidity("Enter a public http or https address without credentials, or clear this field.");
        sourceInput.reportValidity();
        return;
      }
      sourceInput.value = source;
      const payload = formPayload(form);
      if (!sourceEdited && typeInput.value === "account" && source === loginPage && product) {
        payload.metadata.requested_product = product;
      }
      setSubmitState(status, submitButton, "submitting", "Sending your request…");

      try {
        requestKey ||= crypto.randomUUID();
      } catch {
        renderSubmitFailure(status, submitButton, { status: 0 });
        return;
      }
      const sentKey = requestKey;
      const result = await postJSON("/api/forms/submit", payload, sentKey);
      const receipt = result.payload;
      const ticket = ticketNumber(receipt?.trackingId || receipt?.submission?.trackingId);
      if (result.ok && receipt.submitted === true && receipt.stored === true && ticket) {
        const changed = requestKey !== sentKey;
        renderSubmitSuccess(status, submitButton, ticket, changed);
        if (!changed) {
          requestKey = "";
          form.reset();
          updateContext();
        }
        return;
      }

      renderSubmitFailure(status, submitButton, result);
    });
  }

  function publicPage(value) {
    if (!value.trim()) return "";
    try {
      const url = new URL(value);
      if (!/^https?:\/\//i.test(value.trim()) || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
      if (["chemvault.science", window.location.host].includes(url.host) &&
        /^\/(?:pages\/)?feedback(?:\.html)?\/?$/i.test(url.pathname)) return "";
      return url.origin + url.pathname;
    } catch {
      return null;
    }
  }

  function ticketNumber(value) {
    const id = typeof value === "string" ? value.toUpperCase().replace(/\s+/g, "") : "";
    return /^CVF-\d{8}-[A-Z0-9]{6,32}$/.test(id) ? id : "";
  }

  function initTicketLookup(form) {
    const input = form.querySelector("[name='ticket']");
    const button = form.querySelector("[data-ticket-lookup-submit]");
    const status = document.querySelector("[data-ticket-status]");
    const resultPanel = document.querySelector("[data-ticket-result]");
    let pending;

    function clearResult() {
      pending?.abort();
      pending = undefined;
      if (resultPanel) {
        resultPanel.hidden = true;
        resultPanel.innerHTML = "";
      }
      setLookupState(status, button, "", "");
    }

    async function lookupTicket() {
      clearResult();
      const ticket = ticketNumber(input.value);
      if (!ticket) {
        setLookupState(status, button, "error", "Enter the complete CVF ticket number from your receipt.");
        input.focus();
        return;
      }
      const request = new AbortController();
      pending = request;
      setLookupState(status, button, "submitting", "Looking up your ticket…");
      const result = await postJSON(`/api/forms/lookup?ticket=${encodeURIComponent(ticket)}`, null, null, request.signal);
      if (pending !== request) return;
      pending = undefined;
      const payload = result.payload;
      if (!result.ok || payload.ticket !== ticket || payload.submission?.trackingId !== ticket) {
        const message = result.status === 404 ? "No ticket matched. Check the full number and try again."
          : result.status === 429 ? "Too many lookups. Wait a moment and try again."
          : "We couldn’t confirm this ticket. Your number is still here. Check your connection and try again.";
        setLookupState(status, button, "error", message);
        return;
      }
      renderTicketResult(payload, resultPanel);
      setLookupState(status, button, "success", "Ticket loaded. Keep this number private.");
    }

    function followLink() {
      const url = new URL(window.location.href);
      const fragment = new URLSearchParams(url.hash.slice(1));
      const values = [...url.searchParams.getAll("ticket"), ...fragment.getAll("ticket")];
      if (!values.length) return;
      // Clean the active history entry before loading any data. Old query links
      // still work. New links also work in a new tab without a page query.
      url.searchParams.delete("ticket");
      url.hash = "ticket-lookup";
      window.history.replaceState(window.history.state, "", url);
      input.value = values.length === 1 ? values[0] : "";
      document.getElementById("ticket-lookup")?.focus();
      void lookupTicket();
    }

    input.addEventListener("input", clearResult);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!pending) void lookupTicket();
    });
    window.addEventListener("hashchange", followLink);
    followLink();
  }

  function formPayload(target) {
    const data = new FormData(target);
    return {
      type: String(data.get("type") || "feedback"),
      name: String(data.get("name") || "").trim(),
      email: String(data.get("email") || "").trim(),
      subject: String(data.get("subject") || "").trim(),
      message: String(data.get("message") || "").trim(),
      source_url: String(data.get("source_url") || "").trim(),
      metadata: {
        page_title: "Feedback · ChemVault",
        user_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ""
      }
    };
  }

  async function postJSON(url, payload, requestKey, signal) {
    try {
      const deadline = globalThis.AbortSignal?.timeout?.(20_000);
      const response = await fetch(url, {
        method: payload ? "POST" : "GET",
        mode: "same-origin",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: signal && deadline && AbortSignal.any ? AbortSignal.any([signal, deadline]) : deadline || signal,
        headers: payload ? { "content-type": "application/json", "Idempotency-Key": requestKey } : {},
        body: payload ? JSON.stringify(payload) : undefined
      });
      const body = await response.json().catch(() => null);
      return { ok: response.ok && body?.ok === true, status: response.status, payload: body };
    } catch {
      return { ok: false, status: 0 };
    }
  }

  function renderSubmitSuccess(status, button, ticket, changed) {
    // Stay on this page so opening the receipt preserves any later edits.
    const href = `#ticket=${encodeURIComponent(ticket)}`;
    status.dataset.state = "success";
    status.innerHTML = `Request saved. Use ticket <a href="${href}">${escapeHTML(ticket)}</a> to check replies. Keep this number private.` +
      (changed ? " Your later edits have not been sent." : "");
    setButton(button, false, "Send request");
  }

  function renderSubmitFailure(status, button, result) {
    const hint = result.status === 429 ? "Wait a moment and try again."
      : result.status === 400 ? "Check your email, subject and message before trying again."
      : "Check your connection and try again.";
    status.dataset.state = "error";
    status.textContent = "We couldn’t confirm receipt. Your entries are still here. " + hint;
    setButton(button, false, "Send request");
  }

  function renderTicketResult(payload, resultPanel) {
    if (!resultPanel) return;
    const submission = payload.submission || {};
    const replies = Array.isArray(payload.replies) ? payload.replies : [];
    const answers = Array.isArray(submission.answers) ? submission.answers : [];
    resultPanel.innerHTML = `
      <article class="forms-panel">
        <div class="forms-panel__header">
          <div>
            <h3>${escapeHTML(submission.subject || "Feedback submission")}</h3>
            <p>${escapeHTML(submission.trackingId || payload.ticket || "")}</p>
          </div>
          <span class="forms-badge" data-tone="blue">${escapeHTML(submission.status || "new")}</span>
        </div>
        <div class="forms-meta-grid">
          ${metaItem("Created", formatDate(submission.createdAt))}
          ${metaItem("Updated", formatDate(submission.updatedAt))}
          ${metaItem("Type", submission.type)}
          ${metaItem("Priority", submission.priority)}
          ${metaItem("Name", submission.name || "Not provided")}
          ${metaItem("Email", submission.email || "Not provided")}
        </div>
        <div class="forms-form">
          <div class="forms-field">
            <span>Submitted message</span>
            <div class="forms-detail-message">${escapeHTML(submission.message || "")}</div>
          </div>
          ${answers.length ? `
            <div class="forms-field">
              <span>Structured answers</span>
              <div class="forms-replies">
                ${answers.map((answer) => `
                  <article class="forms-reply">
                    <header><strong>${escapeHTML(answer.label || "Answer")}</strong></header>
                    <pre>${escapeHTML(answer.value || "")}</pre>
                  </article>
                `).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </article>
      <article class="forms-panel">
        <div class="forms-panel__header">
          <div>
            <h3>Replies</h3>
            <p>${replies.length ? "Replies saved by the ChemVault team." : "No replies have been saved yet."}</p>
          </div>
        </div>
        <div class="forms-replies">
          ${replies.length ? replies.map((reply) => `
            <article class="forms-reply">
              <header>
                <strong>${escapeHTML(reply.subject || "ChemVault reply")}</strong>
                <span class="forms-badge" data-tone="${reply.status === "sent" ? "green" : "blue"}">${escapeHTML(reply.status || "saved")}</span>
              </header>
              <p>${escapeHTML(formatDate(reply.createdAt))}</p>
              <pre>${escapeHTML(reply.body || "")}</pre>
            </article>
          `).join("") : "<p class=\"forms-status\">No replies yet.</p>"}
        </div>
      </article>
    `;
    resultPanel.hidden = false;
  }

  function metaItem(label, value) {
    return `<div class="forms-meta-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value || "Not provided")}</strong></div>`;
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString();
  }

  function setSubmitState(status, button, state, message) {
    status.dataset.state = state === "success" ? "success" : state === "failed" || state === "error" ? "error" : "";
    status.textContent = message;
    setButton(button, state === "submitting", state === "submitting" ? "Sending…" : "Send request");
  }

  function setLookupState(status, button, state, message) {
    if (status) {
      status.dataset.state = state === "success" ? "success" : state === "failed" || state === "error" ? "error" : "";
      status.textContent = message;
    }
    setButton(button, state === "submitting", state === "submitting" ? "Looking up..." : "Look up ticket");
  }

  function setButton(button, disabled, label) {
    if (!button) return;
    button.disabled = disabled;
    button.textContent = label;
  }

  function escapeHTML(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#039;"
    }[char]));
  }
}());
