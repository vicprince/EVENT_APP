(function () {
  "use strict";

  // Show / hide password
  document.querySelectorAll("[data-toggle-password]").forEach(function (btn) {
    var input = document.getElementById(btn.getAttribute("aria-controls"));
    if (!input) return;
    btn.addEventListener("click", function () {
      var reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.textContent = reveal ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(reveal));
    });
  });

  var form = document.querySelector("[data-auth-form]");
  if (!form) return;

  var alertBox = form.querySelector("[data-alert]");
  var submitBtn = form.querySelector("[type='submit']");
  var idleLabel = submitBtn.textContent;

  function showError(message) {
    alertBox.textContent = message;
    alertBox.hidden = false;
  }

  function hideError() {
    alertBox.hidden = true;
    alertBox.textContent = "";
  }

  function messageFor(status, data) {
    if (data && (data.error || data.message)) return data.error || data.message;
    if (status === 401) return "Username or password is incorrect.";
    if (status === 429) return "Too many attempts. Wait a moment and try again.";
    return "Something went wrong. Please try again.";
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    hideError();

    // Field names come straight from the form, which is built from config/forms.js,
    // so the JSON body always matches what the controller reads from req.body.
    var payload = Object.fromEntries(new FormData(form));

    submitBtn.disabled = true;
    submitBtn.textContent = form.dataset.busyLabel || "Please wait…";

    try {
      var res = await fetch(form.getAttribute("action"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });

      var data = null;
      try { data = await res.json(); } catch (e) { /* non-JSON body */ }

      if (res.ok) {
        window.location.assign(form.dataset.success || "/dashboard");
        return;
      }
      showError(messageFor(res.status, data));
    } catch (err) {
      showError("Can’t reach the server. Check your connection and try again.");
    }

    submitBtn.disabled = false;
    submitBtn.textContent = idleLabel;
  });
})();
