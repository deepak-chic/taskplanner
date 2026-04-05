/**
 * Login page: validate credentials against localStorage users, then set session and redirect.
 */
(function () {
  "use strict";

  if (window.SSPStorage && window.SSPStorage.getSessionUserId()) {
    if (window.SSPStorage.getSessionProfileId()) {
      window.location.href = "app.html";
    } else {
      window.location.href = "profiles.html";
    }
    return;
  }

  var form = document.getElementById("loginForm");
  var errEl = document.getElementById("authError");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    errEl.hidden = true;
    var fd = new FormData(form);
    var email = String(fd.get("email") || "");
    var password = String(fd.get("password") || "");
    var user = window.SSPStorage.login(email, password);
    if (!user) {
      errEl.textContent = "Invalid email or password.";
      errEl.hidden = false;
      return;
    }
    window.SSPStorage.setSession(user.id, null, user.email);
    window.location.href = "profiles.html";
  });
})();
