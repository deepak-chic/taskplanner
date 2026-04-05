(function () {
  "use strict";

  var S = window.SSPStorage;
  if (!S) return;

  var userId = S.getSessionUserId();
  if (!userId) {
    window.location.href = "login.html";
    return;
  }

  var params = new URLSearchParams(window.location.search);
  var profileId = params.get("profileId");
  var sessionPid = S.getSessionProfileId();
  if (!profileId || profileId !== sessionPid) {
    window.location.href = "profiles.html";
    return;
  }

  var prof = S.getProfile(userId, profileId);
  if (!prof) {
    window.location.href = "profiles.html";
    return;
  }
  if (S.profileHasLockCode(prof)) {
    window.location.href = "app.html";
    return;
  }

  var sub = document.getElementById("setCodeSub");
  if (sub) sub.textContent = "Choose a 6-digit code for " + (prof.name || "this profile") + ".";

  var errEl = document.getElementById("setCodeErr");
  var form = document.getElementById("setCodeForm");
  var inpNew = document.getElementById("setCodeNew");
  var inpConf = document.getElementById("setCodeConfirm");
  var backLink = document.getElementById("setCodeBackProfiles");

  function bindDigits(el) {
    if (!el) return;
    el.addEventListener("input", function () {
      el.value = String(el.value || "").replace(/\D/g, "").slice(0, 6);
    });
  }
  bindDigits(inpNew);
  bindDigits(inpConf);

  if (backLink) {
    backLink.addEventListener("click", function () {
      try {
        if (typeof S.clearActiveProfile === "function") {
          S.clearActiveProfile();
        }
      } catch (e1) {}
      window.location.assign("profiles.html");
    });
  }

  if (!form) return;

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (errEl) errEl.hidden = true;
    var a = String(inpNew && inpNew.value ? inpNew.value : "").trim();
    var b = String(inpConf && inpConf.value ? inpConf.value : "").trim();
    S.setProfileLockFromPins(userId, profileId, a, b).then(function (res) {
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.error || "Could not save.";
          errEl.hidden = false;
        }
        return;
      }
      window.location.href = "app.html";
    });
  });
})();
