(function () {
  "use strict";

  const root = document.getElementById("scan-app");
  if (!root) return;

  const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
  const COOLDOWN_MS = 2000; // pause between submissions
  const REPEAT_MS = 4000; // ignore the same code if it stays in front of the camera

  const q = (sel) => root.querySelector(sel);
  const els = {
    alert: q("[data-alert]"),
    stepEvents: q("[data-step-events]"),
    loading: q("[data-loading]"),
    list: q("[data-event-list]"),
    empty: q("[data-empty]"),
    stepScan: q("[data-step-scan]"),
    eventName: q("[data-event-name]"),
    eventMeta: q("[data-event-meta]"),
    back: q("[data-back]"),
    result: q("[data-result]"),
    count: q("[data-count]"),
    manual: q("[data-manual]"),
    manualInput: q("[data-manual-input]"),
  };

  let current = null; // the selected event
  let scanner = null;
  let busy = false;
  let lastText = "";
  let lastAt = 0;
  let sessionCount = 0;

  const fmt = (value) =>
    new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function showAlert(message) {
    els.alert.textContent = message;
    els.alert.hidden = !message;
  }

  async function api(url, options) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      ...options,
    });
    if (res.status === 401) {
      window.location.href = "/login";
      throw new Error("Session expired");
    }
    let body = null;
    try {
      body = await res.json();
    } catch (_) {
      /* non-JSON response */
    }
    return { ok: res.ok, status: res.status, body };
  }

  // ---------- Step 1: events ----------
  const CHECK_IN_LABEL = {
    open: "Check-in open",
    not_yet: "Opens 6 hours before the start",
    ended: "Event ended",
  };

  function renderEvents(events) {
    els.list.replaceChildren();
    events.forEach((ev) => {
      const card = el("article", "panel scan-event");
      card.appendChild(el("h3", "", ev.title));
      card.appendChild(el("p", "muted", ev.location));
      card.appendChild(el("p", "muted", fmt(ev.startDate) + " – " + fmt(ev.endDate)));
      card.appendChild(el("span", "badge scan-event__state scan-event__state--" + ev.checkIn, CHECK_IN_LABEL[ev.checkIn]));

      const btn = el("button", "btn btn--primary", "Scan tickets");
      btn.type = "button";
      btn.disabled = ev.checkIn !== "open";
      btn.addEventListener("click", () => openScanner(ev));
      card.appendChild(btn);
      els.list.appendChild(card);
    });
  }

  async function loadEvents() {
    showAlert("");
    els.loading.hidden = false;
    els.list.hidden = true;
    els.empty.hidden = true;
    try {
      const { ok, body } = await api("/ticket/scan/events");
      if (!ok || !body || !body.success) throw new Error((body && body.message) || "Failed");
      if (body.data.length === 0) {
        els.empty.hidden = false;
      } else {
        renderEvents(body.data);
        els.list.hidden = false;
      }
    } catch (_) {
      showAlert("We couldn’t load your events. Please refresh and try again.");
    } finally {
      els.loading.hidden = true;
    }
  }

  // ---------- Step 2: scanner ----------
  async function stopScanner() {
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
      scanner.clear();
    } catch (_) {
      /* already stopped */
    }
    scanner = null;
  }

  async function openScanner(ev) {
    current = ev;
    sessionCount = 0;
    els.count.textContent = "0";
    els.result.replaceChildren();
    els.eventName.textContent = ev.title;
    els.eventMeta.textContent = ev.location + " · " + fmt(ev.startDate);
    els.stepEvents.hidden = true;
    els.stepScan.hidden = false;
    showAlert("");

    if (typeof Html5Qrcode === "undefined") {
      showAlert("The scanner library didn’t load. Refresh the page, or use the code field below.");
      return;
    }
    scanner = new Html5Qrcode("qr-reader");
    try {
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        onDecoded,
        () => {} // per-frame "no QR found" noise
      );
    } catch (_) {
      showAlert(
        "Couldn’t start the camera. Allow camera access (the site must be on HTTPS), or use the code field below."
      );
    }
  }

  async function closeScanner() {
    await stopScanner();
    current = null;
    els.stepScan.hidden = true;
    els.stepEvents.hidden = false;
    loadEvents(); // refresh check-in windows
  }

  function onDecoded(text) {
    if (busy) return;
    const now = Date.now();
    if (text === lastText && now - lastAt < REPEAT_MS) return;
    lastText = text;
    lastAt = now;
    submit(text);
  }

  // ---------- Result display ----------
  const TITLES = {
    checked_in: ["ok", "Checked in"],
    already_used: ["warn", "Already scanned"],
    wrong_event: ["bad", "Wrong event"],
    cancelled: ["bad", "Ticket cancelled"],
    payment_unconfirmed: ["bad", "Payment not confirmed"],
    event_not_open: ["bad", "Check-in closed"],
    invalid: ["bad", "Invalid ticket"],
  };

  function showResult(kind, title, message, ticket, outcome) {
    const box = el("div", "scan-result scan-result--" + kind);
    box.appendChild(el("h3", "", title));
    box.appendChild(el("p", "", message));

    if (ticket) {
      const dl = el("dl", "scan-result__details");
      const row = (label, value) => {
        const wrap = el("div");
        wrap.appendChild(el("dt", "", label));
        wrap.appendChild(el("dd", "", value));
        dl.appendChild(wrap);
      };
      row("Attendee", ticket.attendee.name);
      if (ticket.attendee.occupation) row("Occupation", ticket.attendee.occupation);
      row("Ticket", ticket.ticketNumber);
      row("Event", ticket.event.title);
      if (ticket.checkedInAt) {
        row(outcome === "already_used" ? "First scanned" : "Checked in", fmt(ticket.checkedInAt));
      }
      box.appendChild(dl);
    }

    els.result.replaceChildren(box);
    if (navigator.vibrate) navigator.vibrate(kind === "ok" ? 80 : [80, 60, 80]);
  }

  async function submit(raw) {
    const token = String(raw).trim();
    if (!TOKEN_RE.test(token)) {
      showResult("bad", "Not a ticket", "This QR code isn’t an event ticket.");
      return;
    }
    if (!current) return;

    busy = true;
    try {
      const { body } = await api("/ticket/scan/check-in", {
        method: "POST",
        body: JSON.stringify({ eventId: current._id, token }),
      });

      if (body && body.outcome && TITLES[body.outcome]) {
        const [kind, title] = TITLES[body.outcome];
        showResult(kind, title, body.message, body.ticket, body.outcome);
        if (body.outcome === "checked_in") {
          sessionCount += 1;
          els.count.textContent = String(sessionCount);
        }
      } else {
        showResult("bad", "Couldn’t check in", (body && body.message) || "Something went wrong. Try again.");
      }
    } catch (_) {
      showResult("bad", "Couldn’t check in", "Network problem. Check your connection and scan again.");
    } finally {
      setTimeout(() => {
        busy = false;
      }, COOLDOWN_MS);
    }
  }

  // ---------- Wiring ----------
  els.back.addEventListener("click", closeScanner);
  els.manual.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = els.manualInput.value.trim();
    els.manualInput.value = "";
    if (value && !busy) submit(value);
  });
  window.addEventListener("pagehide", stopScanner);

  loadEvents();
})();