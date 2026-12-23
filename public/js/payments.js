(function () {
  "use strict";

  var root = document.getElementById("payments-app");
  if (!root) return;

  var IS_CREATOR = root.dataset.role === "creator";

  var $ = function (sel) { return root.querySelector(sel); };
  var loader = $("[data-loading]");
  var panel = $("[data-panel]");
  var summary = $("[data-summary]");
  var alertBox = $("[data-history-alert]");
  var toast = $("[data-toast]"); // attendee view only

  // Attendee view only
  var table = $("[data-history-table]");
  var body = $("[data-history-body]");
  var empty = $(".empty");

  var redirecting = false;

  var dateFmt = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });

  var moneyFmt = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  // Creator amounts always show as ₦1,234.00, whatever the browser locale.
  var nairaFmt = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "NGN",
    currencyDisplay: "narrowSymbol"
  });

  // These are the statuses stored in MongoDB.
  var STATUS_LABELS = {
    successful: "Paid",
    pending: "Pending",
    failed: "Failed",
    refunded: "Refunded"
  };

  var MESSAGES = {
    successful: ["Payment confirmed. Your ticket is booked.", false],
    failed: ["Payment was unsuccessful or cancelled. Please try again.", true],
    pending: ["Your payment is still being processed. Check the table below shortly.", false],
    refunded: ["Your payment has been refunded.", true],
    error: ["We couldn’t confirm that payment. If you were charged, it will show up below once confirmed.", true]
  };

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function show(node, message) {
    if (!node) return;
    node.textContent = message || "";
    node.hidden = !message;
  }

  // Takes the skeleton cards away once data has rendered (or failed).
  // If we're bouncing to /login the skeleton stays up, so no empty state flashes first.
  function finishLoading() {
    if (redirecting) return;
    if (loader) loader.hidden = true;
    root.setAttribute("aria-busy", "false");
  }

  async function getJson(url) {
    var res = await fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });

    if (res.status === 401) {
      redirecting = true;
      window.location.assign("/login");
      return null;
    }

    var data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON body */ }

    if (!res.ok) {
      throw new Error((data && data.message) || "Unable to load payments.");
    }
    return data || {};
  }

  // ---------- attendee ----------
  function showReturnedPayment() {
    var status = new URLSearchParams(window.location.search).get("payment");
    if (!status) return;

    var m = MESSAGES[status] || MESSAGES.error;

    if (toast) {
      toast.classList.toggle("alert--error", m[1]);
      toast.classList.toggle("alert--ok", !m[1]);
      toast.setAttribute("role", m[1] ? "alert" : "status");
      show(toast, m[0]);
    }

    window.history.replaceState({}, "", window.location.pathname);
  }

  function cell(label, cls, text) {
    var td = el("td", cls, text);
    td.setAttribute("data-label", label);
    return td;
  }

  function buildRow(p) {
    var tr = el("tr");

    tr.appendChild(cell("Event", "event-name", p.eventName || "—"));
    tr.appendChild(cell("Email", "muted-cell", p.email || "—"));

    var ref = cell("Reference", "ref-cell");
    var wrap = el("span", "ref");

    wrap.appendChild(el("code", null, p.reference || "—"));

    var copy = el("button", "copy-btn", "Copy");
    copy.type = "button";
    copy.setAttribute("aria-label", "Copy reference " + p.reference);

    copy.addEventListener("click", function () {
      if (!navigator.clipboard || !p.reference) return;

      navigator.clipboard.writeText(p.reference).then(function () {
        copy.textContent = "Copied";
        setTimeout(function () {
          copy.textContent = "Copy";
        }, 1500);
      }).catch(function () {
        copy.textContent = "Failed";
      });
    });

    wrap.appendChild(copy);
    ref.appendChild(wrap);
    tr.appendChild(ref);

    tr.appendChild(cell("Amount", "num", moneyFmt.format(Number(p.amount) || 0)));
    tr.appendChild(cell("Currency", null, p.currency || "NGN"));

    var st = cell("Status");
    var status = p.status || "pending";

    st.appendChild(
      el(
        "span",
        "pay-status pay-status--" + status,
        STATUS_LABELS[status] || status
      )
    );

    tr.appendChild(st);

    tr.appendChild(
      cell(
        "Paid at",
        "muted-cell",
        status === "successful" && p.paidAt
          ? dateFmt.format(new Date(p.paidAt))
          : "—"
      )
    );

    return tr;
  }

  async function loadHistory() {
    show(alertBox, "");

    try {
      var data = await getJson("/payment/history");
      if (!data) return;

      var rows = Array.isArray(data.data) ? data.data : [];

      body.replaceChildren();

      table.hidden = rows.length === 0;
      empty.hidden = rows.length > 0;
      summary.hidden = rows.length === 0;

      var total = 0;
      var successful = 0;
      var pending = 0;
      var other = 0;
      var currency = "NGN";

      rows.forEach(function (p) {
        if (p.status === "successful") {
          successful++;
          total += Number(p.amount) || 0;
          currency = p.currency || currency;
        } else if (p.status === "pending") {
          pending++;
        } else {
          other++;
        }

        body.appendChild(buildRow(p));
      });

      $("[data-total]").textContent =
        new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: currency
        }).format(total);

      $("[data-count-success]").textContent = successful;
      $("[data-count-pending]").textContent = pending;
      $("[data-count-failed]").textContent = other;

    } catch (err) {
      table.hidden = true;
      empty.hidden = true;
      summary.hidden = true;

      show(
        alertBox,
        err.message || "Unable to load payments."
      );
    } finally {
      if (!redirecting) panel.hidden = false;
      finishLoading();
    }
  }

  // ---------- creator ----------
  function detailRow(label, value, cls) {
    var row = el("div", cls);
    row.appendChild(el("dt", null, label));
    row.appendChild(el("dd", null, value));
    return row;
  }

  function ticketsLabel(ev) {
    var sold = Number(ev.ticketsSold) || 0;
    var capacity = Number(ev.capacity) || 0;
    var label = sold + " of " + capacity;
    if (capacity > 0) {
      label += sold >= capacity
        ? " · Sold out"
        : " · " + Math.round((sold / capacity) * 100) + "%";
    }
    return label;
  }

    // Tickets scanned = tickets checked in (status "used"), shown against tickets sold.
  function scannedLabel(ev) {
    var sold = Number(ev.ticketsSold) || 0;
    var scanned = Number(ev.ticketsScanned) || 0;
    var label = scanned + " of " + sold;
    if (sold > 0) label += " · " + Math.round((scanned / sold) * 100) + "%";
    return label;
  }

  // Same card shell as the events page, with sales figures instead of event details.
  // Same card shell as the events page, with sales figures instead of event details.
  function buildSalesCard(ev) {
    var card = el("article", "event-card");
    var cardBody = el("div", "event-card__body");

    var head = el("div", "event-card__head");
    head.appendChild(el("h3", "event-card__title", ev.title));
    head.appendChild(el("span", "badge", ev.status));
    cardBody.appendChild(head);

    var details = el("dl", "details details--sales");
    details.appendChild(detailRow("Attendees", String(Number(ev.attendees) || 0)));
    // Side by side: Tickets sold (unchanged) and Tickets scanned (new).
    details.appendChild(detailRow("Tickets sold", ticketsLabel(ev), "details__half"));
    details.appendChild(detailRow("Tickets scanned", scannedLabel(ev), "details__half"));
    details.appendChild(detailRow(
      "Latest purchase",
      ev.lastPurchaseAt ? dateFmt.format(new Date(ev.lastPurchaseAt)) : "—"
    ));
    cardBody.appendChild(details);

    var amount = el("p", "event-card__price", nairaFmt.format(Number(ev.totalAmount) || 0));
    amount.appendChild(document.createTextNode(" "));
    amount.appendChild(el("span", "muted", "received"));
    cardBody.appendChild(amount);

    card.appendChild(cardBody);
    return card;
  }

  async function loadCreatorSales() {
    show(alertBox, "");

    var cards = $("[data-cards]");
    var grid = $("[data-card-grid]");
    var noEvents = $("[data-empty-no-events]");
    var noSales = $("[data-empty-no-sales]");

    try {
      var res = await getJson("/payment/creator-summary");
      if (!res) return;

      var data = res.data || {};
      var events = Array.isArray(data.events) ? data.events : [];
      var totals = data.totals || {};

      var hasEvents = events.length > 0;
      var hasSales = Number(totals.ticketsSold) > 0;

      // Cards only when there's something real to show; otherwise a friendly message.
      summary.hidden = !hasSales;
      cards.hidden = !hasSales;
      panel.hidden = hasSales;
      noEvents.hidden = hasEvents;
      noSales.hidden = !hasEvents || hasSales;

      if (hasSales) {
        $("[data-total]").textContent = nairaFmt.format(Number(totals.totalAmount) || 0);
        $("[data-count-events]").textContent = Number(totals.eventCount) || events.length;
        $("[data-count-open]").textContent = Number(totals.openEvents) || 0;
        $("[data-count-tickets]").textContent = Number(totals.ticketsSold) || 0;

        var frag = document.createDocumentFragment();
        events.forEach(function (ev) { frag.appendChild(buildSalesCard(ev)); });
        grid.replaceChildren(frag);
      }
    } catch (err) {
      summary.hidden = true;
      cards.hidden = true;
      noEvents.hidden = true;
      noSales.hidden = true;
      panel.hidden = false;

      show(alertBox, err.message || "Unable to load ticket sales.");
    } finally {
      finishLoading();
    }
  }

  // if (IS_CREATOR) {
  //   loadCreatorSales();
  // } else {
  //   showReturnedPayment();
  //   loadHistory();
  // }

  if (IS_CREATOR) {
    loadCreatorSales();

    // Check-ins happen on another page or device, so refresh the numbers when the creator
    // comes back to this tab, and every 20 seconds while it stays open and visible.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !redirecting) loadCreatorSales();
    });
    setInterval(function () {
      if (!document.hidden && !redirecting) loadCreatorSales();
    }, 20000);
  } else {
    showReturnedPayment();
    loadHistory();
  }

})();
