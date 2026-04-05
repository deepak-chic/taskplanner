/**
 * SSP Storage — localStorage with per-account isolation for groups & tasks (keyed by user email).
 * Users registry stays global for login. Group data is duplicated across member account buckets for consistency.
 * NOTE: Passwords plain text for demo only.
 */
(function (global) {
  "use strict";

  var KEYS = {
    USERS: "ssp_users_v1",
    SESSION: "ssp_session_v1",
    MIGRATION_ACCOUNT_SCOPE: "ssp_migration_account_scope_v2",
    MIGRATION_GROUP_SIMPLIFY: "ssp_migration_group_simplify_v1",
    /** Legacy (removed after migration) */
    GROUPS_LEGACY: "ssp_family_groups_v1",
    TASKS_LEGACY: "ssp_tasks_v3",
    TASKS_LEGACY_V2: "ssp_tasks_v2",
  };

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function normalizeEmail(e) {
    return String(e || "").trim().toLowerCase();
  }

  function accountDataKey(email) {
    var e = normalizeEmail(email);
    if (!e) return null;
    var safe = e.replace(/[^a-z0-9]/gi, "_");
    return "ssp_acc_v2_" + safe;
  }

  function readAccountBundle(email) {
    var key = accountDataKey(email);
    if (!key) return { groups: [], tasks: [] };
    var data = readJSON(key, null);
    if (!data || typeof data !== "object") {
      return { groups: [], tasks: [], trash: [] };
    }
    return {
      groups: Array.isArray(data.groups) ? data.groups : [],
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      trash: Array.isArray(data.trash) ? data.trash : [],
    };
  }

  /** Deleted tasks expire from recycle bin after this many milliseconds (10 days). */
  var TRASH_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;

  function writeAccountBundle(email, bundle) {
    var key = accountDataKey(email);
    if (!key) return;
    writeJSON(key, {
      groups: bundle.groups || [],
      tasks: bundle.tasks || [],
      trash: bundle.trash || [],
    });
  }

  function getEmailsForMemberIds(memberIds) {
    var emails = [];
    var users = Storage.getUsers();
    var i, j;
    for (i = 0; i < memberIds.length; i++) {
      for (j = 0; j < users.length; j++) {
        if (users[j].id === memberIds[i]) {
          var em = normalizeEmail(users[j].email);
          if (em && emails.indexOf(em) < 0) emails.push(em);
          break;
        }
      }
    }
    return emails;
  }

  function deepClone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function migrateTaskFieldsInPlace(tasks) {
    if (!Array.isArray(tasks)) return;
    var changed = false;
    var i;
    for (i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (!t.profileId && t.createdBy) {
        var u = Storage.getUserById(t.createdBy);
        if (u) {
          ensureUserProfiles(u);
          u = Storage.getUserById(t.createdBy);
          var first = u.profiles && u.profiles[0];
          if (first) {
            t.profileId = first.id;
            changed = true;
          }
        }
      }
      if (t.completed && !t.completedAt) {
        if (t.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(t.deadline))) {
          var parts = String(t.deadline).split("-").map(Number);
          var syn = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
          t.completedAt = syn.toISOString();
        } else {
          t.completedAt = new Date().toISOString();
        }
        changed = true;
      }
    }
    return changed;
  }

  function migrateLegacyGlobalToAccountScoped() {
    if (readJSON(KEYS.MIGRATION_ACCOUNT_SCOPE, false)) return;

    var legacyGroups = readJSON(KEYS.GROUPS_LEGACY, null);
    var legacyTasks = readJSON(KEYS.TASKS_LEGACY, null);

    if (legacyTasks === null && localStorage.getItem(KEYS.TASKS_LEGACY) === null) {
      var leg = readJSON(KEYS.TASKS_LEGACY_V2, null);
      if (leg !== null && Array.isArray(leg)) {
        writeJSON(KEYS.TASKS_LEGACY, leg);
        localStorage.removeItem(KEYS.TASKS_LEGACY_V2);
        legacyTasks = readJSON(KEYS.TASKS_LEGACY, []);
      }
    }

    legacyGroups = Array.isArray(legacyGroups) ? legacyGroups : [];
    legacyTasks = Array.isArray(legacyTasks) ? legacyTasks : [];

    var users = Storage.getUsers();
    var u;
    for (u = 0; u < users.length; u++) {
      var email = normalizeEmail(users[u].email);
      if (!email) continue;
      var uid = users[u].id;
      var bundle = readAccountBundle(email);
      var g, t, k;
      for (g = 0; g < legacyGroups.length; g++) {
        var grp = legacyGroups[g];
        if (grp.memberIds && grp.memberIds.indexOf(uid) >= 0) {
          if (!bundle.groups.some(function (x) {
            return x.id === grp.id;
          })) {
            bundle.groups.push(deepClone(grp));
          }
        }
      }
      for (t = 0; t < legacyTasks.length; t++) {
        var tk = legacyTasks[t];
        if (!tk.familyGroupId && !tk.groupId) continue;
        var tGid = tk.groupId || tk.familyGroupId;
        var gr = null;
        for (k = 0; k < legacyGroups.length; k++) {
          if (legacyGroups[k].id === tGid) {
            gr = legacyGroups[k];
            break;
          }
        }
        if (gr && gr.memberIds && gr.memberIds.indexOf(uid) >= 0) {
          if (!bundle.tasks.some(function (x) {
            return x.id === tk.id;
          })) {
            bundle.tasks.push(deepClone(tk));
          }
        }
      }
      migrateTaskFieldsInPlace(bundle.tasks);
      writeAccountBundle(email, bundle);
    }

    localStorage.removeItem(KEYS.GROUPS_LEGACY);
    localStorage.removeItem(KEYS.TASKS_LEGACY);
    localStorage.removeItem(KEYS.TASKS_LEGACY_V2);
    writeJSON(KEYS.MIGRATION_ACCOUNT_SCOPE, true);
  }

  function generateId() {
    return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  }

  function generateProfileId() {
    return "prof_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9);
  }

  function validateProfilePinFormat(pin) {
    var s = String(pin == null ? "" : pin).trim();
    if (!/^\d{6}$/.test(s)) {
      return { ok: false, error: "Login code must be exactly 6 digits (numbers only)." };
    }
    return { ok: true, pin: s };
  }

  function hexFromBuffer(buf) {
    return Array.from(new Uint8Array(buf))
      .map(function (b) {
        return ("0" + b.toString(16)).slice(-2);
      })
      .join("");
  }

  function hashProfilePinFallback(payload) {
    var h = 2166136261;
    var i;
    for (i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var hex = (h >>> 0).toString(16);
    var j;
    var snip = "";
    for (j = 0; j < Math.min(payload.length, 80); j++) {
      snip += ("0" + payload.charCodeAt(j).toString(16)).slice(-2);
    }
    return "fnv1a_" + hex + "_" + snip;
  }

  function hashProfilePin(userId, profileId, pin) {
    var payload = "ssp_profile_pin_v1|" + userId + "|" + profileId + "|" + pin;
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest) {
        return crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload)).then(hexFromBuffer);
      }
    } catch (ePin) {}
    return Promise.resolve(hashProfilePinFallback(payload));
  }

  /** True when profile has a non-empty stored lock hash (missing/null/whitespace = no code). */
  function profileHasValidLockCode(profile) {
    if (!profile) return false;
    var h = profile.lockCodeHash;
    if (h == null) return false;
    if (typeof h !== "string") return false;
    return String(h).trim().length > 0;
  }

  function verifyProfilePin(userId, profile, pin) {
    if (!profileHasValidLockCode(profile)) return Promise.resolve(false);
    return hashProfilePin(userId, profile.id, pin).then(function (h) {
      return h === profile.lockCodeHash;
    });
  }

  function ensureUserProfiles(user) {
    if (!user) return user;
    if (user.profiles && Array.isArray(user.profiles) && user.profiles.length > 0) return user;
    var prof = {
      id: generateProfileId(),
      name: user.name || "Profile",
      avatar: user.avatar || "\uD83D\uDCDA",
      createdAt: user.createdAt || new Date().toISOString(),
    };
    user.profiles = [prof];
    var users = Storage.getUsers();
    var i;
    for (i = 0; i < users.length; i++) {
      if (users[i].id === user.id) {
        users[i] = user;
        Storage.saveUsers(users);
        break;
      }
    }
    return user;
  }

  function taskGroupId(t) {
    if (!t) return null;
    return t.groupId != null && t.groupId !== "" ? t.groupId : t.familyGroupId || null;
  }

  function syncTaskToAllMemberStores(task) {
    var gId = taskGroupId(task);
    if (!task || !gId) return;
    var g = Storage.getGroupById(gId);
    if (!g) return;
    var emails = getEmailsForMemberIds(g.memberIds);
    var i;
    for (i = 0; i < emails.length; i++) {
      var bundle = readAccountBundle(emails[i]);
      bundle.tasks = bundle.tasks.filter(function (t) {
        return t.id !== task.id;
      });
      bundle.tasks.unshift(deepClone(task));
      writeAccountBundle(emails[i], bundle);
    }
  }

  function removeTaskFromAllMemberStores(taskId, groupId) {
    if (!groupId) return;
    var g = Storage.getGroupById(groupId);
    if (!g) return;
    var emails = getEmailsForMemberIds(g.memberIds);
    var i;
    for (i = 0; i < emails.length; i++) {
      var bundle = readAccountBundle(emails[i]);
      bundle.tasks = bundle.tasks.filter(function (t) {
        return t.id !== taskId;
      });
      writeAccountBundle(emails[i], bundle);
    }
  }

  function saveGroupEverywhere(group) {
    var emails = getEmailsForMemberIds(group.memberIds);
    var i;
    for (i = 0; i < emails.length; i++) {
      var bundle = readAccountBundle(emails[i]);
      var j;
      var found = false;
      for (j = 0; j < bundle.groups.length; j++) {
        if (bundle.groups[j].id === group.id) {
          bundle.groups[j] = deepClone(group);
          found = true;
          break;
        }
      }
      if (!found) bundle.groups.push(deepClone(group));
      writeAccountBundle(emails[i], bundle);
    }
  }

  function deleteGroupFromStore(email, groupId) {
    var bundle = readAccountBundle(email);
    bundle.groups = bundle.groups.filter(function (g) {
      return g.id !== groupId;
    });
    bundle.tasks = bundle.tasks.filter(function (t) {
      return taskGroupId(t) !== groupId;
    });
    bundle.trash = (bundle.trash || []).filter(function (t) {
      return taskGroupId(t) !== groupId;
    });
    writeAccountBundle(email, bundle);
  }

  function migrateGroupSimplifyV1() {
    if (readJSON(KEYS.MIGRATION_GROUP_SIMPLIFY, false)) return;
    try {
      localStorage.removeItem("ssp_invite_index_v1");
    } catch (e1) {}

    var users = readJSON(KEYS.USERS, []);
    var ui;
    for (ui = 0; ui < users.length; ui++) {
      var u = users[ui];
      if (!u) continue;
      if (u.familyGroupId != null && u.familyGroupId !== "" && (u.groupId == null || u.groupId === "")) {
        u.groupId = u.familyGroupId;
      }
      delete u.familyGroupId;
    }
    writeJSON(KEYS.USERS, users);

    for (ui = 0; ui < users.length; ui++) {
      var em = normalizeEmail(users[ui].email);
      if (!em) continue;
      var bundle = readAccountBundle(em);
      var gi, ti;
      for (gi = 0; gi < bundle.groups.length; gi++) {
        if (bundle.groups[gi]) delete bundle.groups[gi].code;
      }
      for (ti = 0; ti < bundle.tasks.length; ti++) {
        var tk = bundle.tasks[ti];
        if (!tk) continue;
        if (tk.familyGroupId != null && tk.familyGroupId !== "" && (tk.groupId == null || tk.groupId === "")) {
          tk.groupId = tk.familyGroupId;
        }
        delete tk.familyGroupId;
      }
      writeAccountBundle(em, bundle);
    }
    writeJSON(KEYS.MIGRATION_GROUP_SIMPLIFY, true);
  }

  var Storage = {
    KEYS: KEYS,

    getSession: function () {
      return readJSON(KEYS.SESSION, null);
    },

    getSessionUserId: function () {
      var s = readJSON(KEYS.SESSION, null);
      return s && s.userId ? s.userId : null;
    },

    getSessionProfileId: function () {
      var s = readJSON(KEYS.SESSION, null);
      return s && s.profileId ? s.profileId : null;
    },

    /** @param {string} [userEmail] normalized; stored for account-scoped data routing */
    setSession: function (userId, profileId, userEmail) {
      var o = { userId: userId };
      if (profileId) o.profileId = profileId;
      if (userEmail) o.userEmail = normalizeEmail(userEmail);
      writeJSON(KEYS.SESSION, o);
    },

    setActiveProfile: function (profileId) {
      var s = readJSON(KEYS.SESSION, null);
      if (!s || !s.userId) return false;
      s.profileId = profileId;
      var u = Storage.getUserById(s.userId);
      if (u && u.email && !s.userEmail) s.userEmail = normalizeEmail(u.email);
      writeJSON(KEYS.SESSION, s);
      return true;
    },

    /** Drop active profile from session (still logged in). */
    clearActiveProfile: function () {
      var s = readJSON(KEYS.SESSION, null);
      if (!s || !s.userId) return false;
      var o = { userId: s.userId };
      if (s.userEmail) o.userEmail = normalizeEmail(s.userEmail);
      writeJSON(KEYS.SESSION, o);
      return true;
    },

    clearSession: function () {
      localStorage.removeItem(KEYS.SESSION);
    },

    getSessionUserEmail: function () {
      var s = readJSON(KEYS.SESSION, null);
      if (s && s.userEmail) return normalizeEmail(s.userEmail);
      var uid = s && s.userId;
      if (uid) {
        var user = Storage.getUserById(uid);
        return user && user.email ? normalizeEmail(user.email) : null;
      }
      return null;
    },

    getUsers: function () {
      return readJSON(KEYS.USERS, []);
    },

    saveUsers: function (users) {
      writeJSON(KEYS.USERS, users);
    },

    getUserById: function (id) {
      var users = Storage.getUsers();
      for (var i = 0; i < users.length; i++) {
        if (users[i].id === id) {
          return ensureUserProfiles(users[i]);
        }
      }
      return null;
    },

    getUserByEmail: function (email) {
      var e = normalizeEmail(email);
      var users = Storage.getUsers();
      for (var i = 0; i < users.length; i++) {
        if (users[i].email === e) return users[i];
      }
      return null;
    },

    registerUser: function (payload) {
      var name = String(payload.name || "").trim();
      var email = normalizeEmail(payload.email || "");
      var password = String(payload.password || "");
      var avatar = payload.avatar || "\uD83D\uDCDA";
      var pin = String(payload.profilePin || "").trim();
      var pinConfirm = String(payload.profilePinConfirm || "").trim();

      if (!name || !email || !password) {
        return Promise.resolve({ ok: false, error: "Please fill in all fields." });
      }
      var pv = validateProfilePinFormat(pin);
      if (!pv.ok) return Promise.resolve({ ok: false, error: pv.error });
      if (pin !== pinConfirm) {
        return Promise.resolve({ ok: false, error: "Login codes do not match." });
      }
      if (Storage.getUserByEmail(email)) {
        return Promise.resolve({ ok: false, error: "That email is already registered." });
      }

      var uid = generateId();
      var pid = generateProfileId();
      return hashProfilePin(uid, pid, pv.pin).then(function (lockHash) {
        var user = {
          id: uid,
          name: name,
          email: email,
          password: password,
          avatar: avatar,
          groupId: null,
          createdAt: new Date().toISOString(),
          profiles: [
            {
              id: pid,
              name: name,
              avatar: avatar,
              createdAt: new Date().toISOString(),
              lockCodeHash: lockHash,
            },
          ],
        };
        var users = Storage.getUsers();
        users.push(user);
        Storage.saveUsers(users);
        writeAccountBundle(email, { groups: [], tasks: [] });
        return { ok: true, user: user };
      });
    },

    login: function (email, password) {
      var u = Storage.getUserByEmail(email);
      if (!u || u.password !== String(password)) return null;
      ensureUserProfiles(u);
      return Storage.getUserById(u.id);
    },

    getProfile: function (userId, profileId) {
      var u = Storage.getUserById(userId);
      if (!u || !u.profiles) return null;
      var j;
      for (j = 0; j < u.profiles.length; j++) {
        if (u.profiles[j].id === profileId) return u.profiles[j];
      }
      return null;
    },

    addProfile: function (userId, payload) {
      var u = Storage.getUserById(userId);
      if (!u) return Promise.resolve({ ok: false, error: "Invalid account." });
      ensureUserProfiles(u);
      u = Storage.getUserById(userId);
      var pname = String(payload.name || "").trim();
      if (!pname) return Promise.resolve({ ok: false, error: "Please enter a profile name." });
      var pin = String(payload.profilePin || "").trim();
      var pinConfirm = String(payload.profilePinConfirm || "").trim();
      var pv = validateProfilePinFormat(pin);
      if (!pv.ok) return Promise.resolve({ ok: false, error: pv.error });
      if (pin !== pinConfirm) {
        return Promise.resolve({ ok: false, error: "Login codes do not match." });
      }
      var pavatar = payload.avatar || "\uD83D\uDCDA";
      var newId = generateProfileId();
      return hashProfilePin(userId, newId, pv.pin).then(function (lockHash) {
        var prof = {
          id: newId,
          name: pname,
          avatar: pavatar,
          createdAt: new Date().toISOString(),
          lockCodeHash: lockHash,
        };
        var u2 = Storage.getUserById(userId);
        var list = (u2 && u2.profiles) ? u2.profiles.slice() : [];
        list.push(prof);
        Storage.updateUser(userId, { profiles: list });
        return { ok: true, profile: prof };
      });
    },

    profileHasLockCode: function (profile) {
      return profileHasValidLockCode(profile);
    },

    validateProfilePinFormat: validateProfilePinFormat,

    hashProfilePin: hashProfilePin,

    verifyProfilePin: verifyProfilePin,

    setProfileLockFromPins: function (userId, profileId, newPin, confirmPin) {
      var fmt = validateProfilePinFormat(newPin);
      if (!fmt.ok) return Promise.resolve({ ok: false, error: fmt.error });
      if (String(newPin).trim() !== String(confirmPin).trim()) {
        return Promise.resolve({ ok: false, error: "Login codes do not match." });
      }
      var p = Storage.getProfile(userId, profileId);
      if (!p) return Promise.resolve({ ok: false, error: "Profile not found." });
      if (profileHasValidLockCode(p)) {
        return Promise.resolve({ ok: false, error: "This profile already has a login code." });
      }
      return hashProfilePin(userId, profileId, fmt.pin).then(function (h) {
        var u = Storage.getUserById(userId);
        if (!u || !u.profiles) return { ok: false, error: "Could not save." };
        var list = u.profiles.map(function (pr) {
          if (pr.id !== profileId) return pr;
          var n = {};
          var k;
          for (k in pr) {
            if (Object.prototype.hasOwnProperty.call(pr, k)) n[k] = pr[k];
          }
          n.lockCodeHash = h;
          return n;
        });
        Storage.updateUser(userId, { profiles: list });
        return { ok: true };
      });
    },

    changeProfileLockCode: function (userId, profileId, currentPin, newPin, confirmPin) {
      var fmt = validateProfilePinFormat(newPin);
      if (!fmt.ok) return Promise.resolve({ ok: false, error: fmt.error });
      if (String(newPin).trim() !== String(confirmPin).trim()) {
        return Promise.resolve({ ok: false, error: "New codes do not match." });
      }
      var p = Storage.getProfile(userId, profileId);
      if (!p) return Promise.resolve({ ok: false, error: "Profile not found." });
      return verifyProfilePin(userId, p, String(currentPin || "").trim()).then(function (okCur) {
        if (!okCur) return { ok: false, error: "Current login code is incorrect." };
        return hashProfilePin(userId, profileId, fmt.pin).then(function (h) {
          var u = Storage.getUserById(userId);
          if (!u || !u.profiles) return { ok: false, error: "Could not save." };
          var list = u.profiles.map(function (pr) {
            if (pr.id !== profileId) return pr;
            var n = {};
            var k;
            for (k in pr) {
              if (Object.prototype.hasOwnProperty.call(pr, k)) n[k] = pr[k];
            }
            n.lockCodeHash = h;
            return n;
          });
          Storage.updateUser(userId, { profiles: list });
          return { ok: true };
        });
      });
    },

    updateSubProfile: function (userId, profileId, patch) {
      var u = Storage.getUserById(userId);
      if (!u || !u.profiles) return null;
      var list = [];
      var j;
      var found = false;
      for (j = 0; j < u.profiles.length; j++) {
        var p = u.profiles[j];
        if (p.id === profileId) {
          found = true;
          var next = {};
          var k;
          for (k in p) {
            if (Object.prototype.hasOwnProperty.call(p, k)) next[k] = p[k];
          }
          if (patch.name != null) next.name = String(patch.name).trim() || p.name;
          if (patch.avatar != null) next.avatar = patch.avatar;
          list.push(next);
        } else {
          list.push(p);
        }
      }
      if (!found) return null;
      Storage.updateUser(userId, { profiles: list });
      return Storage.getProfile(userId, profileId);
    },

    updateUser: function (userId, patch) {
      var users = Storage.getUsers();
      var i;
      for (i = 0; i < users.length; i++) {
        if (users[i].id === userId) {
          var next = {};
          var k;
          for (k in users[i]) {
            if (Object.prototype.hasOwnProperty.call(users[i], k)) next[k] = users[i][k];
          }
          for (k in patch) {
            if (Object.prototype.hasOwnProperty.call(patch, k)) next[k] = patch[k];
          }
          users[i] = next;
          Storage.saveUsers(users);
          return users[i];
        }
      }
      return null;
    },

    getGroups: function () {
      var email = Storage.getSessionUserEmail();
      if (!email) return [];
      var uid = Storage.getSessionUserId();
      var bundle = readAccountBundle(email);
      var groups = bundle.groups || [];
      return groups.filter(function (g) {
        return uid && g.memberIds && g.memberIds.indexOf(uid) >= 0;
      });
    },

    saveGroups: function (groups) {
      var email = Storage.getSessionUserEmail();
      if (!email) return;
      var bundle = readAccountBundle(email);
      bundle.groups = groups;
      writeAccountBundle(email, bundle);
    },

    getGroupById: function (id) {
      var list = Storage.getGroups();
      var i;
      for (i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    },

    createGroup: function (userId, name) {
      var user = Storage.getUserById(userId);
      if (!user) return { ok: false, error: "Invalid user." };
      var ownerEmail = normalizeEmail(user.email);
      if (!ownerEmail) return { ok: false, error: "Account email missing." };
      if (user.groupId) {
        return { ok: false, error: "You are already in a group. Leave it first from Profile." };
      }
      var bundle = readAccountBundle(ownerEmail);
      var group = {
        id: generateId(),
        name: String(name || "My group").trim() || "My group",
        createdBy: userId,
        memberIds: [userId],
        createdAt: new Date().toISOString(),
      };
      bundle.groups.push(group);
      writeAccountBundle(ownerEmail, bundle);
      Storage.updateUser(userId, { groupId: group.id });
      return { ok: true, group: group };
    },

    /**
     * Add another registered account to the actor's group. Actor must be logged in (session).
     */
    addMemberToGroup: function (actorUserId, targetUserId) {
      if (actorUserId === targetUserId) {
        return { ok: false, error: "You cannot add yourself." };
      }
      var actor = Storage.getUserById(actorUserId);
      var target = Storage.getUserById(targetUserId);
      if (!actor || !target) return { ok: false, error: "User not found." };
      var gid = actor.groupId;
      if (!gid) return { ok: false, error: "You are not in a group." };
      var group = Storage.getGroupById(gid);
      if (!group) return { ok: false, error: "Group not found." };
      if (group.memberIds.indexOf(actorUserId) < 0) {
        return { ok: false, error: "You are not a member of this group." };
      }
      if (target.groupId) {
        return { ok: false, error: "That account is already in a group. They must leave it first." };
      }
      var mids = group.memberIds.slice();
      if (mids.indexOf(targetUserId) >= 0) {
        return { ok: false, error: "That account is already in this group." };
      }
      mids.push(targetUserId);
      group.memberIds = mids;
      saveGroupEverywhere(group);

      var actorEmail = normalizeEmail(actor.email);
      var targetEmail = normalizeEmail(target.email);
      var srcBundle = readAccountBundle(actorEmail);
      var dstBundle = readAccountBundle(targetEmail);
      var ti;
      for (ti = 0; ti < srcBundle.tasks.length; ti++) {
        var tk = srcBundle.tasks[ti];
        if (taskGroupId(tk) === group.id && !dstBundle.tasks.some(function (x) {
          return x.id === tk.id;
        })) {
          dstBundle.tasks.push(deepClone(tk));
        }
      }
      writeAccountBundle(targetEmail, dstBundle);

      Storage.updateUser(targetUserId, { groupId: group.id });
      return { ok: true, group: group };
    },

    leaveGroup: function (userId) {
      var user = Storage.getUserById(userId);
      if (!user || !user.groupId) return { ok: true };
      var gid = user.groupId;
      var group = Storage.getGroupById(gid);
      if (!group) {
        Storage.updateUser(userId, { groupId: null });
        return { ok: true };
      }

      var prevMemberIds = group.memberIds.slice();
      var leaverEmail = normalizeEmail(user.email);
      group.memberIds = group.memberIds.filter(function (id) {
        return id !== userId;
      });

      deleteGroupFromStore(leaverEmail, gid);

      if (group.memberIds.length === 0) {
        var emails = getEmailsForMemberIds(prevMemberIds);
        var ei;
        for (ei = 0; ei < emails.length; ei++) {
          deleteGroupFromStore(emails[ei], gid);
        }
      } else {
        saveGroupEverywhere(group);
      }

      Storage.updateUser(userId, { groupId: null });
      return { ok: true };
    },

    deleteTasksByGroup: function (groupId) {
      var found = null;
      var users = Storage.getUsers();
      var ui;
      for (ui = 0; ui < users.length; ui++) {
        var em = normalizeEmail(users[ui].email);
        if (!em) continue;
        var bundle = readAccountBundle(em);
        var gi;
        for (gi = 0; gi < bundle.groups.length; gi++) {
          if (bundle.groups[gi].id === groupId) {
            found = bundle.groups[gi];
            break;
          }
        }
        if (found) break;
      }
      if (!found) return;
      var memberIds = found.memberIds && found.memberIds.length ? found.memberIds : [found.createdBy];
      var emails = getEmailsForMemberIds(memberIds);
      var i;
      for (i = 0; i < emails.length; i++) {
        deleteGroupFromStore(emails[i], groupId);
      }
    },

    getTasks: function () {
      var email = Storage.getSessionUserEmail();
      if (!email) return [];
      var bundle = readAccountBundle(email);
      return bundle.tasks || [];
    },

    saveTasks: function (tasks) {
      var email = Storage.getSessionUserEmail();
      if (!email) return;
      var bundle = readAccountBundle(email);
      bundle.tasks = tasks;
      writeAccountBundle(email, bundle);
    },

    addTask: function (task) {
      if (taskGroupId(task)) {
        syncTaskToAllMemberStores(task);
        return;
      }
      var email = Storage.getSessionUserEmail();
      if (!email) return;
      var bundle = readAccountBundle(email);
      bundle.tasks.unshift(task);
      writeAccountBundle(email, bundle);
    },

    updateTask: function (taskId, patch) {
      var all = Storage.getTasks();
      var i;
      var found = null;
      for (i = 0; i < all.length; i++) {
        if (all[i].id === taskId) {
          found = all[i];
          break;
        }
      }
      if (!found) return null;
      var next = {};
      var k;
      for (k in found) {
        if (Object.prototype.hasOwnProperty.call(found, k)) next[k] = found[k];
      }
      for (k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) next[k] = patch[k];
      }
      if (taskGroupId(next)) {
        syncTaskToAllMemberStores(next);
      } else {
        var email = Storage.getSessionUserEmail();
        if (!email) return null;
        var bundle = readAccountBundle(email);
        var j;
        for (j = 0; j < bundle.tasks.length; j++) {
          if (bundle.tasks[j].id === taskId) {
            bundle.tasks[j] = next;
            break;
          }
        }
        writeAccountBundle(email, bundle);
      }
      return next;
    },

    /**
     * Soft-delete: remove from active tasks and append to this account's recycle bin with deletedAt.
     * Group tasks are removed from every member's task list; only the deleter's bundle gets a trash copy.
     */
    deleteTask: function (taskId) {
      var email = Storage.getSessionUserEmail();
      if (!email) return;
      var all = Storage.getTasks();
      var i;
      var found = null;
      for (i = 0; i < all.length; i++) {
        if (all[i].id === taskId) {
          found = all[i];
          break;
        }
      }
      if (!found) return;
      var tr = deepClone(found);
      tr.deletedAt = new Date().toISOString();

      var delGid = taskGroupId(found);
      if (delGid) {
        removeTaskFromAllMemberStores(taskId, delGid);
        var bundleG = readAccountBundle(email);
        bundleG.trash = bundleG.trash || [];
        bundleG.trash = bundleG.trash.filter(function (t) {
          return t.id !== taskId;
        });
        bundleG.trash.unshift(tr);
        writeAccountBundle(email, bundleG);
        return;
      }
      var bundle = readAccountBundle(email);
      bundle.tasks = bundle.tasks.filter(function (t) {
        return t.id !== taskId;
      });
      bundle.trash = bundle.trash || [];
      bundle.trash = bundle.trash.filter(function (t) {
        return t.id !== taskId;
      });
      bundle.trash.unshift(tr);
      writeAccountBundle(email, bundle);
    },

    permanentlyDeleteFromTrash: function (taskId) {
      var em = Storage.getSessionUserEmail();
      if (!em) return;
      var bundle = readAccountBundle(em);
      bundle.trash = (bundle.trash || []).filter(function (t) {
        return t.id !== taskId;
      });
      writeAccountBundle(em, bundle);
    },

    /** Drop trash items older than TRASH_RETENTION_MS for the logged-in account. */
    purgeExpiredTrash: function () {
      var em = Storage.getSessionUserEmail();
      if (!em) return;
      var bundle = readAccountBundle(em);
      var arr = bundle.trash || [];
      var now = Date.now();
      var next = arr.filter(function (t) {
        var ts = Date.parse(t.deletedAt || "");
        if (isNaN(ts)) return true;
        return now - ts < TRASH_RETENTION_MS;
      });
      if (next.length !== arr.length) {
        bundle.trash = next;
        writeAccountBundle(em, bundle);
      }
    },

    getTrashForProfile: function (userId, profileId) {
      if (!userId || !profileId) return [];
      var em = Storage.getSessionUserEmail();
      if (!em) return [];
      var bundle = readAccountBundle(em);
      return (bundle.trash || []).filter(function (t) {
        return t.createdBy === userId && t.profileId === profileId;
      });
    },

    getTasksVisibleToUser: function (userId, profileId) {
      var user = Storage.getUserById(userId);
      if (!user || !profileId) return [];
      var all = Storage.getTasks();
      return all.filter(function (t) {
        var tg = taskGroupId(t);
        if (tg) {
          return user.groupId && tg === user.groupId;
        }
        return t.createdBy === userId && t.profileId === profileId;
      });
    },

    getGroupTasksForUser: function (userId) {
      var user = Storage.getUserById(userId);
      if (!user || !user.groupId) return [];
      var gid = user.groupId;
      return Storage.getTasks().filter(function (t) {
        return taskGroupId(t) === gid;
      });
    },

    getMyTasks: function (userId, profileId) {
      if (!profileId) return [];
      return Storage.getTasks().filter(function (t) {
        return t.createdBy === userId && t.profileId === profileId;
      });
    },
  };

  migrateLegacyGlobalToAccountScoped();
  migrateGroupSimplifyV1();

  global.SSPStorage = Storage;
})(typeof window !== "undefined" ? window : this);
