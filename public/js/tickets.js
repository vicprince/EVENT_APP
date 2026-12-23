(function () {
  "use strict";

  var root = document.getElementById("tickets-app");
  var grid = root && root.querySelector("[data-grid]");
  if (!root || !grid) return;

  var APP_NAME = root.dataset.appName || "Evently";

  // 3x keeps the QR code sharp: a ticket about 340px wide on screen becomes a ~1000px image.
  var PIXEL_RATIO = 3;
  // Safari can paint the first html-to-image render without its images and fonts, so it gets one throwaway pass.
  var IS_SAFARI = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

  var $ = function (sel) { return root.querySelector(sel); };
  var loader = $("[data-loading]");
  var emptyBox = $("[data-empty]");
  var alertBox = $("[data-alert]");
  var toast = $("[data-toast]");
  var shareDialog = document.querySelector("[data-share-dialog]");
  var shareLink = document.querySelector("[data-share-link]");
  var shareDownload = document.querySelector("[data-share-download]");

  var redirecting = false;
  var fallbackItem = null; // ticket the WhatsApp fallback dialog is currently about

  var dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  var timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  var dateTimeFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  var shortDateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

  var STATUS_LABELS = { valid: "Valid", used: "Used", cancelled: "Cancelled" };

  var ICONS = {
    ticket: '<path d="M4 8a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2.2a1.8 1.8 0 0 0 0 3.6V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.2a1.8 1.8 0 0 0 0-3.6z"/><path d="M14 7.5v9" stroke-dasharray="1.6 2.2"/>',
    download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/>',
    chat: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4.1A8 8 0 1 1 20 11.5z"/>'
  };

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Icons are fixed strings from ICONS above, never user data.
  function icon(name, size) {
    var s = size || 20;
    var wrap = el("span", "ico");
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + "</svg>";
    return wrap;
  }

  function show(node, message) {
    if (!node) return;
    node.textContent = message || "";
    node.hidden = !message;
  }

  var toastTimer;
  function flash(message, type) {
    if (!toast) return;
    toast.classList.toggle("alert--error", type === "error");
    toast.classList.toggle("alert--ok", type !== "error");
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    show(toast, message);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { show(toast, ""); }, type === "error" ? 8000 : 6000);
  }

  function setBusy(btn, busy, text) {
    var label = btn.querySelector("[data-label]");
    btn.disabled = busy;
    if (!label) return;
    if (busy) {
      btn.dataset.idle = label.textContent;
      label.textContent = text;
    } else if (btn.dataset.idle) {
      label.textContent = btn.dataset.idle;
    }
  }

  function actionButton(cls, iconName, label, ariaLabel) {
    var b = el("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", ariaLabel);
    b.appendChild(icon(iconName));
    var span = el("span", null, label);
    span.setAttribute("data-label", "");
    b.appendChild(span);
    return b;
  }

  function formatMoney(amount, currency) {
    var n = Number(amount) || 0;
    if (n <= 0) return "Free";
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "NGN", currencyDisplay: "narrowSymbol", maximumFractionDigits: 2 }).format(n);
    } catch (e) {
      return n.toFixed(2) + " " + (currency || "");
    }
  }

  // Same day: Date + Time. Several days: Starts + Ends, each with its own date.
  function scheduleRows(ev) {
    if (!ev) return [];
    var s = new Date(ev.startDate), e = new Date(ev.endDate);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return [];
    if (s.toDateString() === e.toDateString()) {
      return [["Date", dayFmt.format(s)], ["Time", timeFmt.format(s) + " – " + timeFmt.format(e)]];
    }
    return [["Starts", dateTimeFmt.format(s)], ["Ends", dateTimeFmt.format(e)]];
  }

  function fileNameFor(t, title) {
    var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "ticket";
    return slug + "-" + t.ticketNumber + ".png";
  }

  // The message that is prefilled in WhatsApp. Only what is already printed on the ticket:
  // no email, no payment details and no link that unlocks the ticket.
  function shareText(item) {
    var lines = ["My ticket for " + item.title];
    var rows = scheduleRows(item.ticket.event);
    if (rows.length) lines.push(rows.map(function (r) { return r[1]; }).join(", "));
    lines.push("Ticket number: " + item.ticket.ticketNumber);
    return lines.join("\n");
  }

  function whatsappUrl(item) {
    return "https://wa.me/?text=" + encodeURIComponent(shareText(item));
  }

  async function getJson(url) {
    var res = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (res.status === 401) {
      redirecting = true;
      window.location.assign("/login");
      return null;
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON body */ }
    if (!res.ok) throw new Error((data && data.message) || "Unable to load your tickets.");
    return data || {};
  }

  // ---------- ticket image (PNG) ----------
  var queue = Promise.resolve(); // renders run one at a time so a long list doesn't freeze the page
  var fontCss = null;            // font CSS is fetched once and reused for every ticket

  async function renderPng(node) {
    var lib = window.htmlToImage;
    if (!lib) throw new Error("The image tools didn’t load. Refresh the page and try again.");

    // Draw only after the web fonts are ready, or the image gets the fallback fonts.
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) { /* draw anyway */ }
    }
    if (fontCss === null) {
      try { fontCss = await lib.getFontEmbedCSS(node); } catch (e) { fontCss = ""; }
    }

    var options = { pixelRatio: PIXEL_RATIO, fontEmbedCSS: fontCss };
    if (IS_SAFARI) await lib.toBlob(node, options);
    var blob = await lib.toBlob(node, options);
    if (!blob) throw new Error("Couldn’t create the ticket image. Please try again.");
    return blob;
  }

  function enqueueRender(node) {
    var job = queue.then(function () { return renderPng(node); });
    queue = job.catch(function () { /* keep the queue moving */ });
    return job;
  }

  // One image per ticket, made once and reused by Download, Share and the pre-render below.
  function getBlob(item) {
    if (!item.blobPromise) {
      item.blobPromise = enqueueRender(item.sheet).then(function (blob) {
        item.ready = true;
        return blob;
      });
      item.blobPromise.catch(function () { item.blobPromise = null; }); // allow a retry
    }
    return item.blobPromise;
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  async function downloadTicket(item, btn) {
    setBusy(btn, true, "Preparing…");
    try {
      saveBlob(await getBlob(item), item.filename);
    } catch (err) {
      flash(err.message || "Couldn’t create the ticket image. Please try again.", "error");
    } finally {
      setBusy(btn, false);
    }
  }

  // ---------- WhatsApp ----------
  function openShareFallback(item) {
    fallbackItem = item;
    shareLink.href = whatsappUrl(item);
    if (shareDialog && typeof shareDialog.showModal === "function") {
      shareDialog.showModal();
    } else {
      window.open(shareLink.href, "_blank", "noopener");
    }
  }

  async function shareTicket(item, btn) {
    var wasReady = item.ready === true;
    setBusy(btn, true, "Preparing…");
    try {
      var blob = await getBlob(item);
      var file = new File([blob], item.filename, { type: "image/png" });
      var data = { files: [file], title: item.title, text: shareText(item) };

      // The whole ticket image goes through the device's own share sheet, where the person
      // picks WhatsApp and a chat and presses send themselves.
      if (navigator.canShare && navigator.share && navigator.canShare(data)) {
        try {
          await navigator.share(data);
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return; // the share sheet was closed
          if (err && err.name === "NotAllowedError" && !wasReady) {
            // Making the image took long enough that the browser dropped the tap. The image is
            // saved now, so the next tap shares instantly.
            flash("Your ticket image is ready. Tap Share to WhatsApp again to send it.");
            return;
          }
          // Any other failure: use the fallback below.
        }
      }
      openShareFallback(item);
    } catch (err) {
      flash(err.message || "Couldn’t create the ticket image. Please try again.", "error");
    } finally {
      setBusy(btn, false);
    }
  }

  if (shareDialog) {
    shareDialog.querySelectorAll("[data-close]").forEach(function (b) {
      b.addEventListener("click", function () { shareDialog.close(); });
    });
    shareDialog.addEventListener("click", function (e) { if (e.target === shareDialog) shareDialog.close(); });
  }
  if (shareDownload) {
    shareDownload.addEventListener("click", function () {
      if (fallbackItem) downloadTicket(fallbackItem, shareDownload);
    });
  }

  // ---------- building a ticket ----------
  function row(label, value, cls) {
    var d = el("div", cls || null);
    d.appendChild(el("dt", null, label));
    d.appendChild(el("dd", null, value));
    return d;
  }

  function buildTicket(t) {
    var ev = t.event;
    var title = ev ? ev.title : "Event no longer available";
    var status = t.status;
    var attendee = t.attendee || {};

    var item = { ticket: t, title: title, filename: fileNameFor(t, title), blobPromise: null, ready: false };

    var wrap = el("div", "tk-item");
    var sheet = el("div", "tk-sheet");
    sheet.setAttribute("role", "group");
    sheet.setAttribute("aria-label", "Ticket for " + title);
    var card = el("article", "tk tk--" + status);

    // Top part: event and attendee details
    var main = el("div", "tk__main");

    var top = el("div", "tk__top");
    var brand = el("span", "tk__brand");
    var mark = el("span", "tk__brand-mark");
    mark.appendChild(icon("ticket", 16));
    brand.appendChild(mark);
    brand.appendChild(el("span", null, APP_NAME));
    top.appendChild(brand);
    top.appendChild(el("span", "tk__status tk__status--" + status, STATUS_LABELS[status] || status));
    main.appendChild(top);

    main.appendChild(el("h2", "tk__title", title));
    // if (ev && ev.description) main.appendChild(el("p", "tk__desc", ev.description));

    // var facts = el("dl", "tk__facts");
    // scheduleRows(ev).forEach(function (r) { facts.appendChild(row(r[0], r[1])); });
    // if (ev && ev.location) facts.appendChild(row("Location", ev.location, "is-wide"));
    // facts.appendChild(row("Ticket price", formatMoney(t.price, t.currency), "is-wide"));
    // main.appendChild(facts);

    // var people = el("dl", "tk__people");
    // people.appendChild(row("Attendee", attendee.name || "Attendee"));
    // Accounts created before occupation existed simply don't get this line.
    // if (attendee.occupation) people.appendChild(row("Occupation", attendee.occupation));
    // if (attendee.email) people.appendChild(row("Email", attendee.email));
    // main.appendChild(people);
    card.appendChild(main);

    // Bottom part: QR code and ticket number
    var stub = el("div", "tk__stub");
    var tear = el("div", "tk__tear");
    tear.setAttribute("aria-hidden", "true");
    stub.appendChild(tear);

    var qr = el("div", "tk__qr");
    if (t.qrCode) {
      var img = el("img");
      img.src = t.qrCode;
      img.alt = "QR code for ticket " + t.ticketNumber;
      qr.appendChild(img);
    } else {
      qr.className = "tk__qr tk__qr--off";
      var offText = "QR code unavailable. Refresh the page to try again.";
      if (status === "used") {
        offText = t.checkedInAt ? "Checked in on " + dateTimeFmt.format(new Date(t.checkedInAt)) : "This ticket has been used";
      } else if (status === "cancelled") {
        offText = "This ticket was cancelled";
      }
      qr.appendChild(el("span", null, offText));
    }
    stub.appendChild(qr);

    stub.appendChild(el("p", "tk__number", t.ticketNumber));
    stub.appendChild(el("p", "tk__note", status === "valid" ? "Admit one. Show this code at the entrance." : "Admit one"));
    stub.appendChild(el("p", "tk__note", "Issued " + shortDateFmt.format(new Date(t.issuedAt))));
    card.appendChild(stub);

    sheet.appendChild(card);
    wrap.appendChild(sheet);
    item.sheet = sheet;

    // Buttons sit outside the sheet, so they are never part of the image.
    var actions = el("div", "tk-actions");
    var dl = actionButton("btn btn--primary", "download", "Download", "Download ticket for " + title);
    dl.addEventListener("click", function () { downloadTicket(item, dl); });
    var share = actionButton("btn btn--whatsapp", "chat", "Share to WhatsApp", "Share ticket for " + title + " to WhatsApp");
    share.addEventListener("click", function () { shareTicket(item, share); });
    actions.appendChild(dl);
    actions.appendChild(share);
    wrap.appendChild(actions);

    item.node = wrap;
    return item;
  }

  // ---------- load ----------
  function finishLoading() {
    if (redirecting) return; // keep the placeholders up while we bounce to /login
    if (loader) loader.hidden = true;
    root.setAttribute("aria-busy", "false");
  }

  async function load() {
    show(alertBox, "");
    try {
      var res = await getJson("/ticket/mine");
      if (!res) return;

      var tickets = Array.isArray(res.data) ? res.data : [];
      grid.hidden = tickets.length === 0;
      emptyBox.hidden = tickets.length > 0;
      if (!tickets.length) return;

      var items = tickets.map(buildTicket);
      var frag = document.createDocumentFragment();
      items.forEach(function (it) { frag.appendChild(it.node); });
      grid.replaceChildren(frag);

      // Make each ticket's image shortly before it scrolls into view, so Download and Share
      // are instant (and WhatsApp still counts the tap as a deliberate action).
      if ("IntersectionObserver" in window) {
        var bySheet = new Map(items.map(function (it) { return [it.sheet, it]; }));
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            observer.unobserve(entry.target);
            var it = bySheet.get(entry.target);
            if (it) getBlob(it).catch(function () { /* the button retries when tapped */ });
          });
        }, { rootMargin: "200px" });
        items.forEach(function (it) { observer.observe(it.sheet); });
      }
    } catch (err) {
      grid.hidden = true;
      emptyBox.hidden = true;
      show(alertBox, err.message || "Unable to load your tickets.");
    } finally {
      finishLoading();
    }
  }

  load();
})();
