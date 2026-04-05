/**
 * Profile selection: profiles with a lock code show enter-PIN modal; profiles without go to Set Code page.
 */
(function () {
  "use strict";

  var S = window.SSPStorage;
  if (!S) return;

  var userId = S.getSessionUserId();
  if (!userId) {
    window.location.href = "login.html";
    return;
  }

  var user = S.getUserById(userId);
  if (!user) {
    S.clearSession();
    window.location.href = "login.html";
    return;
  }

  var AVATARS = ["📚", "🎓", "✨", "🌟", "🦊", "🐻", "🐼", "🦁", "🌈", "🚀", "💡", "📝"];

  var grid = document.getElementById("profilesGrid");
  var errEl = document.getElementById("profilesError");
  var emailEl = document.getElementById("profilesAccountEmail");
  var addForm = document.getElementById("addProfileForm");
  var avatarGrid = document.getElementById("newProfileAvatarGrid");
  var avatarInput = document.getElementById("newProfileAvatar");

  var backdrop = document.getElementById("profilePinBackdrop");
  var profilePinTitle = document.getElementById("profilePinTitle");
  var profilePinSub = document.getElementById("profilePinSub");
  var profilePinInput = document.getElementById("profilePinInput");
  var profilePinModalErr = document.getElementById("profilePinModalErr");
  var profilePinCancel = document.getElementById("profilePinCancel");
  var profilePinSubmit = document.getElementById("profilePinSubmit");

  var pendingProfileId = null;

  if (emailEl) {
    emailEl.textContent = user.email ? "Signed in as " + user.email : "";
  }

  if (avatarGrid) {
    AVATARS.forEach(function (emoji, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "avatar-option" + (i === 0 ? " is-selected" : "");
      btn.textContent = emoji;
      btn.addEventListener("click", function () {
        var nodes = avatarGrid.querySelectorAll(".avatar-option");
        for (var j = 0; j < nodes.length; j++) nodes[j].classList.remove("is-selected");
        btn.classList.add("is-selected");
        if (avatarInput) avatarInput.value = emoji;
      });
      avatarGrid.appendChild(btn);
    });
  }

  function bindDigits(el) {
    if (!el) return;
    el.addEventListener("input", function () {
      el.value = String(el.value || "").replace(/\D/g, "").slice(0, 6);
    });
  }
  bindDigits(profilePinInput);
  if (addForm) {
    bindDigits(addForm.querySelector('input[name="profilePin"]'));
    bindDigits(addForm.querySelector('input[name="profilePinConfirm"]'));
  }

  function showErr(msg) {
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  }

  function hideErr() {
    if (errEl) errEl.hidden = true;
  }

  function showModalErr(msg) {
    if (!profilePinModalErr) return;
    profilePinModalErr.textContent = msg;
    profilePinModalErr.hidden = false;
  }

  function hideModalErr() {
    if (profilePinModalErr) profilePinModalErr.hidden = true;
  }

  function isBackdropOpen() {
    return backdrop && !backdrop.hidden;
  }

  function openEnterPinModal(profile) {
    if (!backdrop || !profile || !S.profileHasLockCode(profile)) return;
    pendingProfileId = profile.id;
    hideModalErr();
    backdrop.hidden = false;
    backdrop.setAttribute("aria-hidden", "false");
    if (profilePinTitle) profilePinTitle.textContent = "Enter login code";
    if (profilePinSub) {
      profilePinSub.textContent =
        "Enter the 6-digit code for " + (profile.name || "this profile") + ".";
    }
    if (profilePinInput) {
      profilePinInput.value = "";
      profilePinInput.focus();
    }
  }

  function closePinModal() {
    if (backdrop) {
      backdrop.hidden = true;
      backdrop.setAttribute("aria-hidden", "true");
    }
    pendingProfileId = null;
    hideModalErr();
    if (profilePinInput) profilePinInput.blur();
    if (profilePinInput) profilePinInput.value = "";
  }

  if (typeof window !== "undefined") {
    window.SSPCloseProfilePinModal = closePinModal;
  }

  function goSetCodeForProfile(profileId) {
    if (!profileId) return;
    S.setActiveProfile(profileId);
    window.location.href =
      "set-profile-code.html?profileId=" + encodeURIComponent(profileId);
  }

  function onProfileTileClick(profileId) {
    var fresh = S.getProfile(userId, profileId);
    if (!fresh) {
      showErr("Profile not found. Try refreshing the page.");
      return;
    }
    if (S.profileHasLockCode(fresh)) {
      openEnterPinModal(fresh);
    } else {
      goSetCodeForProfile(fresh.id);
    }
  }

  var profileLockModal = document.querySelector(".profile-lock-modal");
  if (profileLockModal && backdrop) {
    profileLockModal.addEventListener("click", function (e) {
      e.stopPropagation();
    });
  }

  if (profilePinCancel) {
    profilePinCancel.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      closePinModal();
    });
  }

  if (backdrop) {
    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) closePinModal();
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isBackdropOpen()) {
      e.preventDefault();
      closePinModal();
    }
  });

  if (profilePinSubmit) {
    profilePinSubmit.addEventListener("click", function () {
      hideModalErr();
      if (!pendingProfileId) return;
      var fresh = S.getProfile(userId, pendingProfileId);
      if (!fresh) {
        showModalErr("Profile not found.");
        return;
      }
      if (!S.profileHasLockCode(fresh)) {
        closePinModal();
        goSetCodeForProfile(fresh.id);
        return;
      }
      var pin = String(profilePinInput ? profilePinInput.value : "").trim();
      var v = S.validateProfilePinFormat(pin);
      if (!v.ok) {
        showModalErr(v.error);
        return;
      }
      S.verifyProfilePin(userId, fresh, pin).then(function (ok) {
        if (!ok) {
          showModalErr("Incorrect login code. Try again.");
          return;
        }
        S.setActiveProfile(fresh.id);
        window.location.href = "app.html";
      });
    });
  }

  function renderTiles() {
    hideErr();
    if (!grid) return;
    grid.innerHTML = "";
    var u = S.getUserById(userId);
    if (!u || !u.profiles) return;

    u.profiles.forEach(function (p) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "profile-tile";
      btn.setAttribute("role", "listitem");
      btn.setAttribute("aria-label", "Open profile " + p.name);

      var wrap = document.createElement("div");
      wrap.className = "profile-tile__avatar-wrap";
      wrap.textContent = p.avatar || "📚";

      var nm = document.createElement("p");
      nm.className = "profile-tile__name";
      nm.textContent = p.name;

      btn.appendChild(wrap);
      btn.appendChild(nm);
      var pid = p.id;
      btn.addEventListener("click", function () {
        onProfileTileClick(pid);
      });
      grid.appendChild(btn);
    });
  }

  if (addForm) {
    addForm.addEventListener("submit", function (e) {
      e.preventDefault();
      hideErr();
      var fd = new FormData(addForm);
      S.addProfile(userId, {
        name: fd.get("name"),
        avatar: fd.get("avatar") || "📚",
        profilePin: fd.get("profilePin"),
        profilePinConfirm: fd.get("profilePinConfirm"),
      }).then(function (res) {
        if (!res.ok) {
          showErr(res.error || "Could not create profile.");
          return;
        }
        addForm.reset();
        avatarInput.value = "📚";
        var nodes = avatarGrid.querySelectorAll(".avatar-option");
        for (var i = 0; i < nodes.length; i++) {
          nodes[i].classList.toggle("is-selected", i === 0);
        }
        renderTiles();
      });
    });
  }

  var signOutBtn = document.getElementById("profilesSignOut");
  if (signOutBtn) {
    signOutBtn.addEventListener("click", function (e) {
      e.preventDefault();
      S.clearSession();
      window.location.href = "login.html";
    });
  }

  renderTiles();
})();
