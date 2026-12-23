(function () {
  "use strict";

  var sidebar = document.getElementById("sidebar");
  var scrim = document.querySelector("[data-scrim]");
  var toggle = document.querySelector("[data-nav-toggle]");

  function setOpen(open, returnFocus) {
    if (!sidebar || !scrim || !toggle) return;
    sidebar.classList.toggle("is-open", open);
    scrim.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    if (open) {
      var first = sidebar.querySelector("a, button");
      if (first) first.focus();
    } else if (returnFocus) {
      toggle.focus();
    }
  }

  if (toggle) toggle.addEventListener("click", function () {
    setOpen(!sidebar.classList.contains("is-open"));
  });
  if (scrim) scrim.addEventListener("click", function () { setOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sidebar && sidebar.classList.contains("is-open")) setOpen(false, true);
  });

  // Sign out: the route is POST /auth/logout, so a plain link won't work.
  var logout = document.querySelector("[data-logout]");
  if (logout) {
    logout.addEventListener("click", async function () {
      logout.disabled = true;
      try {
        await fetch("/auth/logout", {
          method: "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
      } catch (e) { /* fall through to login page either way */ }
      window.location.assign("/login");
    });
  }
})();
