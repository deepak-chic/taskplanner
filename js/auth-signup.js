/**
 * Signup page: emoji avatar grid + register user in localStorage.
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

  var AVATARS = ["📚", "🎓", "✨", "🌟", "🦊", "🐻", "🐼", "🦁", "🌈", "🚀", "💡", "📝"];

  var grid = document.getElementById("avatarGrid");
  var avatarInput = document.getElementById("avatarInput");
  var form = document.getElementById("signupForm");
  var errEl = document.getElementById("authError");

  AVATARS.forEach(function (emoji, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "avatar-option" + (i === 0 ? " is-selected" : "");
    btn.setAttribute("aria-label", "Avatar " + emoji);
    btn.textContent = emoji;
    btn.addEventListener("click", function () {
      var nodes = grid.querySelectorAll(".avatar-option");
      for (var j = 0; j < nodes.length; j++) nodes[j].classList.remove("is-selected");
      btn.classList.add("is-selected");
      avatarInput.value = emoji;
    });
    grid.appendChild(btn);
  });

  function digitsOnly(el) {
    if (!el) return;
    el.addEventListener("input", function () {
      el.value = String(el.value || "").replace(/\D/g, "").slice(0, 6);
    });
  }
  digitsOnly(form.querySelector('input[name="profilePin"]'));
  digitsOnly(form.querySelector('input[name="profilePinConfirm"]'));

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    errEl.hidden = true;
    var fd = new FormData(form);
    window.SSPStorage
      .registerUser({
        name: fd.get("name"),
        email: fd.get("email"),
        password: fd.get("password"),
        avatar: fd.get("avatar") || "📚",
        profilePin: fd.get("profilePin"),
        profilePinConfirm: fd.get("profilePinConfirm"),
      })
      .then(function (res) {
        if (!res.ok) {
          errEl.textContent = res.error || "Could not sign up.";
          errEl.hidden = false;
          return;
        }
        window.SSPStorage.setSession(res.user.id, null, res.user.email);
        window.location.href = "profiles.html";
      })
      .catch(function () {
        errEl.textContent = "Something went wrong. Try again.";
        errEl.hidden = false;
      });
  });
})();
