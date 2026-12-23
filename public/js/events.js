(function () {
  "use strict";
  const socket = io();

  socket.on("connect", () => {
    console.log("Connected", socket.id);
  })

  var root = document.getElementById("events-app");
  if (!root) return;

  var USER_ID = root.dataset.userId;
  var IS_CREATOR = root.dataset.role === "creator";
  var USER_EMAIL = root.dataset.userEmail;
  var CURRENCY = "NGN"; 

  var state = { search: "", status: "", mine: false, page: 1, limit: 9 };
  var events = new Map(); // id -> event, for the edit form
  var requestSeq = 0;
  var editingId = null;
  var deletingId = null;
  var openForm, openDelete; // assigned below for creators

  var $ = function (sel) { return root.querySelector(sel); };
  var grid = $("[data-grid]");
  var pager = $("[data-pager]");
  var listAlert = $("[data-list-alert]");
  var toast = $("[data-toast]");
  var searchInput = $("[data-search]");

  var dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  var timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  var moneyFmt = new Intl.NumberFormat(undefined, { style: "currency", currency: CURRENCY, maximumFractionDigits: 2 });


  

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var ICONS = {
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    users: '<circle cx="9" cy="8.500" r="3.200"/><path d="M3.500 19c.6-3.200 2.800-5 5.500-5s4.900 1.800 5.500 5M16 5.500a3 3 0 0 1 0 6M17.500 14.200c1.700.6 2.700 2.200 3 4.800"/>',
    edit: '<path d="M4 20h4l10.500-10.500a2.100 2.100 0 0 0-3-3L5 17z"/><path d="m13.500 8.500 3 3"/>',
    trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12a1.500 1.500 0 0 0 1.500 1.400h6.400a1.500 1.500 0 0 0 1.500-1.400L17.500 7M10 11v5M14 11v5"/>'
  };

  function icon(name, size) {
    var s = size || 18;
    var wrap = el("span", "ico");
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + "</svg>";
    return wrap;
  }

  function formatWhen(startIso, endIso) {
    var s = new Date(startIso), e = new Date(endIso);
    var sameDay = s.toDateString() === e.toDateString();
    return dateFmt.format(s) + " – " + (sameDay ? timeFmt.format(e) : dateFmt.format(e));
  }

  function toLocalInput(iso) {
    var d = new Date(iso);
    var off = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - off).toISOString().slice(0, 16);
  }

  function show(node, message) {
    node.textContent = message || "";
    node.hidden = !message;
  }

  var toastTimer;
  function flash(message, type) {
    toast.classList.toggle("alert--error", type === "error");
    toast.classList.toggle("alert--ok", type !== "error");
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    show(toast, message);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { show(toast, ""); }, type === "error" ? 8000 : 5000);
  }

  async function api(url, options) {
    var res = await fetch(url, Object.assign({
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" }
    }, options));
    if (res.status === 401) { window.location.assign("/login"); throw new Error("Session expired"); }
    var data = null;
    try { data = await res.json(); } catch (e) { /* no body */ }
    if (!res.ok) throw new Error((data && (data.message || data.error)) || "Something went wrong. Please try again.");
    return data;
  }

  // ---------- list ----------
  function buildCard(ev) {
    var isOwner = IS_CREATOR && String(ev.createdBy) === USER_ID;
    var card = el("article", "event-card");

    var cover = el("div", "event-card__cover");
    if (ev.coverImage) {
      var img = el("img");
      img.src = ev.coverImage;
      img.alt = "";
      img.loading = "lazy";
      img.addEventListener("error", function () { img.remove(); });
      cover.appendChild(img);
    }
    var badge = el("span", "status status--" + ev.status, ev.status === "open" ? "Open" : "Closed");
    cover.appendChild(badge);
    card.appendChild(cover);

    var body = el("div", "event-card__body");
    var head = el("div", "event-card__head");
    head.appendChild(el("h3", "event-card__title", ev.title));

    if (isOwner) {
      var actions = el("div", "event-card__actions");
      var edit = el("button", "icon-btn");
      edit.type = "button";
      edit.setAttribute("aria-label", "Edit " + ev.title);
      edit.title = "Edit";
      edit.appendChild(icon("edit"));
      edit.addEventListener("click", function () { openForm(ev._id); });
      var del = el("button", "icon-btn icon-btn--danger");
      del.type = "button";
      del.setAttribute("aria-label", "Delete " + ev.title);
      del.title = "Delete";
      del.appendChild(icon("trash"));
      del.addEventListener("click", function () { openDelete(ev._id); });
      actions.appendChild(edit);
      actions.appendChild(del);
      head.appendChild(actions);
    }
    body.appendChild(head);

    body.appendChild(el("p", "event-card__desc", ev.description));

    var meta = el("ul", "event-card__meta");
    [["clock", formatWhen(ev.startDate, ev.endDate)], ["pin", ev.location], ["users", ev.capacity + " spots"]].forEach(function (m) {
      var li = el("li");
      li.appendChild(icon(m[0]));
      li.appendChild(el("span", null, m[1]));
      meta.appendChild(li);
    });
    body.appendChild(meta);

    body.appendChild(el("p", "event-card__price", ev.price > 0 ? moneyFmt.format(ev.price) : "Free"));
    // Creators can't buy tickets (the server rejects it too), so they never get the button.
    if (ev.status === "open" && ev.price > 0 && !IS_CREATOR) {
      var buyButton = el("button", "btn btn--buy", "Buy Ticket");
      buyButton.type = "button";
      buyButton.addEventListener("click", function () { buyTicket(ev, buyButton); });
      body.appendChild(buyButton);
    }
    card.appendChild(body);
    return card;
  }


  // ---------- payments ----------
  // Only the event id goes to the server. Price, user and email are taken from the DB / session.
  function buyTicket(ev, btn) {
    var idle = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Starting payment…";
    function reset() { btn.disabled = false; btn.textContent = idle; }
    console.log(ev)

    socket.timeout(15000).emit("user:payTicket", { eventId: ev._id }, function (err, response) {
      if (err || !response) {
        flash("The server took too long to respond. Please try again.", "error");
        return reset();
      }
      if (!response.success) {
        flash(response.message || "Unable to start payment.", "error");
        if (response.code === "UNAUTHENTICATED") window.location.assign("/login");
        return reset();
      }
      // Initialization only means a checkout page exists. Payment is confirmed on return
      // through /payment/verify, never here.
      flash(response.message || "Redirecting you to complete payment…");
      window.location.assign(response.data.authorizationUrl);
    });
  }

  var PAYMENT_MESSAGES = {
    success: ["Payment confirmed. Your ticket is booked.", "ok"],
    abandoned: ["Payment was cancelled or not completed. You have not been charged.", "error"],
    failed: ["Payment was unsuccessful. Please try again.", "error"],
    pending: ["Your payment is still being processed. Check the history below shortly.", "ok"],
    error: ["We couldn’t confirm that payment. If you were charged, it will show up below once confirmed.", "error"]
  };

  function showReturnedPayment() {
    var params = new URLSearchParams(window.location.search);
    var status = params.get("payment");
    if (!status) return;
    var m = PAYMENT_MESSAGES[status] || PAYMENT_MESSAGES.error;
    flash(m[0], m[1] === "error" ? "error" : undefined);
    window.history.replaceState({}, "", window.location.pathname);
  }

  function renderEmpty() {
    var filtered = state.search || state.status || state.mine;
    var box = el("div", "empty empty--grid");
    box.appendChild(el("h3", null, filtered ? "No events match your search" : "No events yet"));
    box.appendChild(el("p", null, filtered
      ? "Try a different keyword or clear the filters."
      : IS_CREATOR ? "Create your first event and it will show up here." : "New events will be listed here as soon as they’re published."));
    grid.replaceChildren(box);
  }

  function renderSkeleton() {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 3; i++) frag.appendChild(el("div", "event-card event-card--skeleton"));
    grid.replaceChildren(frag);
  }

  async function load() {
    var seq = ++requestSeq;
    grid.setAttribute("aria-busy", "true");
    show(listAlert, "");
    if (!events.size) renderSkeleton();

    var params = new URLSearchParams({ page: state.page, limit: state.limit });
    if (state.search) params.set("search", state.search);
    if (state.status) params.set("status", state.status);
    if (state.mine) params.set("mine", "true");

    try {
      var data = await api("/event/search?" + params.toString());
      if (seq !== requestSeq) return; // a newer request superseded this one
      events = new Map(data.data.map(function (e) { return [e._id, e]; }));

      if (!data.data.length && data.pagination.currentPage > 1) {
        state.page = data.pagination.totalPages;
        return load();
      }
      if (!data.data.length) {
        renderEmpty();
      } else {
        var frag = document.createDocumentFragment();
        data.data.forEach(function (ev) { frag.appendChild(buildCard(ev)); });
        grid.replaceChildren(frag);
      }
      renderPager(data.pagination);
    } catch (err) {
      if (seq !== requestSeq) return;
      grid.replaceChildren();
      show(listAlert, err.message);
      pager.hidden = true;
    } finally {
      if (seq === requestSeq) grid.setAttribute("aria-busy", "false");
    }
  }

  function renderPager(p) {
    pager.hidden = p.totalPages <= 1;
    $("[data-page-info]").textContent = "Page " + p.currentPage + " of " + p.totalPages + " · " + p.totalItems + " events";
    $("[data-prev]").disabled = p.currentPage <= 1;
    $("[data-next]").disabled = p.currentPage >= p.totalPages;
  }

  // ---------- search / filters / pagination ----------
  var debounce;
  searchInput.addEventListener("input", function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () {
      state.search = searchInput.value.trim();
      state.page = 1;
      load();
    }, 300);
  });
  $("[data-search-form]").addEventListener("submit", function (e) {
    e.preventDefault();
    clearTimeout(debounce);
    state.search = searchInput.value.trim();
    state.page = 1;
    load();
  });

  root.querySelectorAll("[data-filter]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var f = btn.dataset.filter;
      state.mine = f === "mine";
      state.status = f === "open" || f === "closed" ? f : "";
      state.page = 1;
      root.querySelectorAll("[data-filter]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      load();
    });
  });

  $("[data-prev]").addEventListener("click", function () { state.page = Math.max(1, state.page - 1); load(); grid.scrollIntoView({ block: "start" }); });
  $("[data-next]").addEventListener("click", function () { state.page += 1; load(); grid.scrollIntoView({ block: "start" }); });

  // ---------- create / edit / delete (creators only) ----------
  if (IS_CREATOR) {
    var formDialog = document.querySelector("[data-event-dialog]");
    var form = document.querySelector("[data-event-form]");
    var f = form.elements;
    var formAlert = document.querySelector("[data-form-alert]");
    var submitBtn = document.querySelector("[data-submit]");
    var deleteDialog = document.querySelector("[data-delete-dialog]");
    var deleteAlert = document.querySelector("[data-delete-alert]");

    document.querySelectorAll("dialog [data-close]").forEach(function (b) {
      b.addEventListener("click", function () { b.closest("dialog").close(); });
    });
    // click on the backdrop closes the dialog
    [formDialog, deleteDialog].forEach(function (d) {
      d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    });

    root.querySelector("[data-create]").addEventListener("click", function () { openForm(null); });

    openForm = function (id) {
      editingId = id;
      form.reset();
      show(formAlert, "");
      var ev = id ? events.get(id) : null;
      document.querySelector("[data-dialog-title]").textContent = ev ? "Edit event" : "Create event";
      submitBtn.textContent = ev ? "Save changes" : "Create event";
      if (ev) {
        f.title.value = ev.title;
        f.description.value = ev.description;
        f.location.value = ev.location;
        f.startDate.value = toLocalInput(ev.startDate);
        f.endDate.value = toLocalInput(ev.endDate);
        f.price.value = ev.price;
        f.capacity.value = ev.capacity;
        f.coverImage.value = ev.coverImage || "";
        f.status.value = ev.status;
      }
      formDialog.showModal();
      f.title.focus();
    }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      show(formAlert, "");
      if (!form.checkValidity()) { form.reportValidity(); return; }

      var start = new Date(f.startDate.value);
      var end = new Date(f.endDate.value);
      if (end <= start) { show(formAlert, "The end date must be after the start date."); return; }

      var payload = {
        title: f.title.value.trim(),
        description: f.description.value.trim(),
        location: f.location.value.trim(),
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        price: Number(f.price.value),
        capacity: Number(f.capacity.value),
        coverImage: f.coverImage.value.trim() || null,
        status: f.status.value
      };

      var idleLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving…";
      try {
        if (editingId) {
          await api("/event/" + editingId, { method: "PATCH", body: JSON.stringify(payload) });
        } else {
          await api("/event", { method: "POST", body: JSON.stringify(payload) });
          state.page = 1;
        }
        formDialog.close();
        flash(editingId ? "Event updated." : "Event created.");
        load();
      } catch (err) {
        show(formAlert, err.message);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = idleLabel;
      }
    });

    openDelete = function (id) {
      var ev = events.get(id);
      if (!ev) return;
      deletingId = id;
      show(deleteAlert, "");
      document.querySelector("[data-delete-name]").textContent = ev.title;
      deleteDialog.showModal();
    };

    document.querySelector("[data-confirm-delete]").addEventListener("click", async function (e) {
      var btn = e.currentTarget;
      btn.disabled = true;
      try {
        await api("/event/" + deletingId, { method: "DELETE" });
        deleteDialog.close();
        flash("Event deleted.");
        load();
      } catch (err) {
        show(deleteAlert, err.message);
      } finally {
        btn.disabled = false;
      }
    });
  }

  showReturnedPayment();
  load();
})();
