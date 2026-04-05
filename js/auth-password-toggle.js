/**
 * Show/hide password: wires each .password-field (input + .password-toggle button).
 * Eye-open icon = password hidden; eye-off = password visible.
 */
(function () {
  "use strict";

  function setState(input, btn, visible) {
    var openIcon = btn.querySelector(".password-toggle__eye-open");
    var offIcon = btn.querySelector(".password-toggle__eye-off");
    input.type = visible ? "text" : "password";
    btn.setAttribute("aria-pressed", visible ? "true" : "false");
    btn.setAttribute("aria-label", visible ? "Hide password" : "Show password");
    btn.title = visible ? "Hide password" : "Show password";
    if (openIcon) openIcon.hidden = visible;
    if (offIcon) offIcon.hidden = !visible;
  }

  function init() {
    document.querySelectorAll(".password-field").forEach(function (wrap) {
      var input = wrap.querySelector("input");
      var btn = wrap.querySelector(".password-toggle");
      if (!input || !btn) return;

      btn.addEventListener("click", function () {
        var visible = input.type !== "password";
        setState(input, btn, !visible);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
