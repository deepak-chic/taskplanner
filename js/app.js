/**
 * Student Study Planner — multi-user shell (session, groups, shared tasks).
 * Depends on js/storage.js (SSPStorage).
 */
(function () {
  "use strict";

  var S = window.SSPStorage;
  if (!S) {
    console.error("SSPStorage missing");
    return;
  }

  var userId = S.getSessionUserId();
  if (!userId) {
    window.location.href = "login.html";
    return;
  }

  var activeProfileId = S.getSessionProfileId();
  if (!activeProfileId) {
    window.location.href = "profiles.html";
    return;
  }

  var gateProf = S.getProfile(userId, activeProfileId);
  if (!gateProf) {
    window.location.href = "profiles.html";
    return;
  }
  if (!S.profileHasLockCode(gateProf)) {
    window.location.href =
      "set-profile-code.html?profileId=" + encodeURIComponent(activeProfileId);
    return;
  }

  var RING_C = 2 * Math.PI * 52;

  var QUOTES = [
    { text: "You don’t have to be great to start, but you have to start to be great.", author: "Zig Ziglar" },
    { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
    { text: "Small progress is still progress.", author: "Anonymous" },
    { text: "Focus on being productive instead of busy.", author: "Tim Ferriss" },
    { text: "Learning never exhausts the mind.", author: "Leonardo da Vinci" },
    { text: "Done is better than perfect.", author: "Sheryl Sandberg" },
  ];

  var AVATARS = ["📚", "🎓", "✨", "🌟", "🦊", "🐻", "🐼", "🦁", "🌈", "🚀", "💡", "📝"];

  /** Group tasks list filter: show everyone's or only current user's */
  var groupListFilter = "all";

  // --- DOM ---
  var sidebar = document.getElementById("sidebar");
  var menuToggle = document.getElementById("menuToggle");
  var sidebarOverlay = document.getElementById("sidebarOverlay");
  var navItems = document.querySelectorAll(".nav-item");
  var views = {
    dashboard: document.getElementById("view-dashboard"),
    myTasks: document.getElementById("view-myTasks"),
    groupTasks: document.getElementById("view-groupTasks"),
    recycleBin: document.getElementById("view-recycleBin"),
    members: document.getElementById("view-members"),
    leaderboard: document.getElementById("view-leaderboard"),
    switchProfile: document.getElementById("view-switchProfile"),
    profile: document.getElementById("view-profile"),
  };

  var currentDateEl = document.getElementById("currentDate");
  var currentTimeEl = document.getElementById("currentTime");
  var quoteTextEl = document.getElementById("quoteText");
  var quoteAuthorEl = document.getElementById("quoteAuthor");

  var statToday = document.getElementById("statToday");
  var statDone = document.getElementById("statDone");
  var statOverdue = document.getElementById("statOverdue");

  var groupSummaryPanel = document.getElementById("groupSummaryPanel");
  var groupSummaryText = document.getElementById("groupSummaryText");

  var taskFormDash = document.getElementById("taskFormDash");
  var dashboardTaskList = document.getElementById("dashboardTaskList");
  var addTaskBlocked = document.getElementById("addTaskBlocked");
  var taskFormDashWrap = document.getElementById("taskFormDashWrap");
  var dashboardEmpty = document.getElementById("dashboardEmpty");

  var progressRingFill = document.getElementById("progressRingFill");
  var progressPct = document.getElementById("progressPct");
  var progressSummary = document.getElementById("progressSummary");
  var memberProgressList = document.getElementById("memberProgressList");
  var memberProgressEmpty = document.getElementById("memberProgressEmpty");

  var myTaskListCurrent = document.getElementById("myTaskListCurrent");
  var myTaskListCompleted = document.getElementById("myTaskListCompleted");
  var myEmpty = document.getElementById("myEmpty");
  var myEmptyCurrent = document.getElementById("myEmptyCurrent");
  var myEmptyCompleted = document.getElementById("myEmptyCompleted");

  var groupTasksNoGroup = document.getElementById("groupTasksNoGroup");
  var groupTasksWithGroup = document.getElementById("groupTasksWithGroup");
  var groupTaskListCurrent = document.getElementById("groupTaskListCurrent");
  var groupTaskListCompleted = document.getElementById("groupTaskListCompleted");
  var groupEmptyCurrent = document.getElementById("groupEmptyCurrent");
  var groupEmptyCompleted = document.getElementById("groupEmptyCompleted");
  var groupTasksEmpty = document.getElementById("groupTasksEmpty");

  var recycleTaskList = document.getElementById("recycleTaskList");
  var recycleEmpty = document.getElementById("recycleEmpty");
  var recycleDeleteConfirmBackdrop = document.getElementById("recycleDeleteConfirmBackdrop");
  var recycleDeleteCancelBtn = document.getElementById("recycleDeleteCancel");
  var recycleDeleteConfirmBtn = document.getElementById("recycleDeleteConfirmBtn");
  var pendingPermanentDeleteTaskId = null;

  var TRASH_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;
  var groupTasksSubtitle = document.getElementById("groupTasksSubtitle");

  var profileForm = document.getElementById("profileForm");
  var profileName = document.getElementById("profileName");
  var profileAvatarGrid = document.getElementById("profileAvatarGrid");
  var profileAvatarInput = document.getElementById("profileAvatarInput");
  var profileSaveMsg = document.getElementById("profileSaveMsg");
  var addProfileFormInProfile = document.getElementById("addProfileFormInProfile");
  var newProfileNameInProfile = document.getElementById("newProfileNameInProfile");
  var newProfileAvatarGridInProfile = document.getElementById("newProfileAvatarGridInProfile");
  var newProfileAvatarInputInProfile = document.getElementById("newProfileAvatarInputInProfile");
  var profileAddMsg = document.getElementById("profileAddMsg");
  var profileGroupIn = document.getElementById("profileGroupIn");
  var profileGroupOut = document.getElementById("profileGroupOut");
  var profileGroupName = document.getElementById("profileGroupName");
  var profileMemberCount = document.getElementById("profileMemberCount");
  var addMemberUserSelect = document.getElementById("addMemberUserSelect");
  var addMemberHint = document.getElementById("addMemberHint");
  var profileGroupErr = document.getElementById("profileGroupErr");
  var btnLogout = document.getElementById("btnLogout");
  var btnLeaveGroup = document.getElementById("btnLeaveGroup");
  var btnCreateGroup = document.getElementById("btnCreateGroup");
  var btnAddMember = document.getElementById("btnAddMember");

  function currentUser() {
    return S.getUserById(S.getSessionUserId());
  }

  function currentProfile() {
    return S.getProfile(S.getSessionUserId(), S.getSessionProfileId());
  }

  // --- Date helpers ---
  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  /**
   * Calendar-only comparison (ignores time). Valid YYYY-MM-DD compares safely as strings.
   * @returns {"overdue"|"today"|"upcoming"|"unknown"}
   */
  function deadlineCalendarStatus(deadlineYmd) {
    var s = String(deadlineYmd || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "unknown";
    var today = todayYmd();
    if (s < today) return "overdue";
    if (s > today) return "upcoming";
    return "today";
  }

  /** Detect local calendar day change (e.g. midnight) and refresh task deadline styling. */
  var lastKnownCalendarDate = todayYmd();

  function parseYmd(ymd) {
    var p = ymd.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function toYmd(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var day = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatLongDate(date) {
    return date.toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  function deadlineMinutesForSort(deadlineTime) {
    if (!deadlineTime || !/^\d{2}:\d{2}$/.test(deadlineTime)) return 24 * 60 + 1;
    var p = deadlineTime.split(":");
    return Number(p[0]) * 60 + Number(p[1]);
  }

  function compareDeadlines(a, b) {
    if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline);
    return deadlineMinutesForSort(a.deadlineTime) - deadlineMinutesForSort(b.deadlineTime);
  }

  function normalizeDeadlineTime(v) {
    var s = String(v || "").trim();
    return /^\d{2}:\d{2}$/.test(s) ? s : "";
  }

  /** Calendar date part only (YYYY-MM-DD) for comparisons with todayYmd(). */
  function taskDeadlineYmd(task) {
    var s = String(task && task.deadline != null ? task.deadline : "").trim();
    var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : s.slice(0, 10);
  }

  function normalizeTask(t) {
    var tt = t.deadlineTime;
    var ok = typeof tt === "string" && /^\d{2}:\d{2}$/.test(tt);
    var c = t.completed;
    var completedBool = c === true || c === 1 || String(c).toLowerCase() === "true";
    var dl = t.deadline;
    if (dl != null && String(dl).length > 0) {
      var dm = String(dl).trim().match(/^(\d{4}-\d{2}-\d{2})/);
      if (dm) dl = dm[1];
    }
    return Object.assign({}, t, {
      deadlineTime: ok ? tt : "",
      completed: completedBool,
      deadline: dl,
    });
  }

  /** Updates dashboard stat cards and progress ring; call on every render so counts stay correct when tasks change on other views. */
  function syncDashboardMetrics() {
    var me = currentUser();
    var pid = S.getSessionProfileId();
    if (!me || !pid) return;

    var mineDash = S.getMyTasks(me.id, pid).map(normalizeTask);
    var t = todayYmd();
    var dueToday = mineDash.filter(function (x) {
      return !x.completed && taskDeadlineYmd(x) === t;
    }).length;
    var done = mineDash.filter(function (x) {
      return x.completed && taskCompletedLocalYmd(x) === t;
    }).length;
    var overdueCount = mineDash.filter(function (x) {
      return !x.completed && deadlineCalendarStatus(taskDeadlineYmd(x)) === "overdue";
    }).length;

    if (statToday) statToday.textContent = String(dueToday);
    if (statDone) statDone.textContent = String(done);
    if (statOverdue) statOverdue.textContent = String(overdueCount);

    var totalMine = mineDash.length;
    var doneToday = done;
    var pct = totalMine === 0 ? 0 : Math.round((doneToday / totalMine) * 100);
    var offset = RING_C - (pct / 100) * RING_C;
    if (progressRingFill) {
      progressRingFill.style.strokeDasharray = String(RING_C);
      progressRingFill.style.strokeDashoffset = String(offset);
    }
    if (progressPct) progressPct.textContent = pct + "%";
    if (progressSummary) {
      progressSummary.textContent =
        doneToday + " of " + totalMine + " completed today (this profile)";
    }
  }

  function toLocalYmdFromDate(date) {
    if (!(date instanceof Date) || isNaN(date.getTime())) return "";
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var day = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function taskDeadlineEndDate(task) {
    var dl = String(task.deadline || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dl)) return null;
    var p = dl.split("-").map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    var tt = task.deadlineTime;
    if (tt && /^\d{2}:\d{2}$/.test(String(tt))) {
      var hm = String(tt).split(":").map(Number);
      d.setHours(hm[0], hm[1], 59, 999);
    } else {
      d.setHours(23, 59, 59, 999);
    }
    return d;
  }

  function parseCompletedAtDate(task) {
    if (!task.completedAt) return null;
    var ts = Date.parse(task.completedAt);
    if (isNaN(ts)) return null;
    return new Date(ts);
  }

  /** Local calendar YYYY-MM-DD when the task was marked complete; empty if unknown. */
  function taskCompletedLocalYmd(task) {
    var d = parseCompletedAtDate(task);
    if (!d) return "";
    return toLocalYmdFromDate(d);
  }

  function isOnTimeCompleted(task) {
    if (!task.completed) return false;
    var end = taskDeadlineEndDate(task);
    if (!end) return false;
    var ca = parseCompletedAtDate(task);
    if (!ca) return false;
    return ca.getTime() <= end.getTime();
  }

  function computeStreakFromSortedDescYmds(descYmds) {
    if (!descYmds || descYmds.length === 0) return 0;
    var streak = 1;
    var i;
    for (i = 1; i < descYmds.length; i++) {
      var d0 = parseYmd(descYmds[i - 1]);
      var d1 = parseYmd(descYmds[i]);
      var diff = Math.round((d0.getTime() - d1.getTime()) / 86400000);
      if (diff === 1) streak++;
      else break;
    }
    return streak;
  }

  function buildLeaderboardMetrics(profileTasks) {
    var total = profileTasks.length;
    var completed = profileTasks.filter(function (t) {
      return t.completed;
    });
    var completedCount = completed.length;
    var completionRate = total === 0 ? 0 : (completedCount / total) * 100;
    var onTime = 0;
    var daySet = {};
    var j;
    for (j = 0; j < completed.length; j++) {
      var tk = completed[j];
      if (isOnTimeCompleted(tk)) onTime++;
      var ca = parseCompletedAtDate(tk);
      if (ca) {
        var ymd = toLocalYmdFromDate(ca);
        if (ymd) daySet[ymd] = true;
      }
    }
    var daysArr = Object.keys(daySet).sort().reverse();
    var streak = computeStreakFromSortedDescYmds(daysArr);
    var score = completionRate * 0.5 + onTime * 3 + streak * 5;
    return {
      total: total,
      completedCount: completedCount,
      completionRate: completionRate,
      onTimeCount: onTime,
      streak: streak,
      score: score,
    };
  }

  function formatLeaderboardScore(n) {
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function formatLeaderboardPct(n) {
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function formatTimeDisplay(hhmm) {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "";
    var p = hhmm.split(":").map(Number);
    var d = new Date();
    d.setHours(p[0], p[1], 0, 0);
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function formatDueLine(task) {
    var today = todayYmd();
    var dateStr;
    if (task.deadline === today) dateStr = "today";
    else {
      try {
        dateStr = parseYmd(task.deadline).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
      } catch (e) {
        dateStr = task.deadline;
      }
    }
    var timeStr = formatTimeDisplay(task.deadlineTime);
    return timeStr ? dateStr + " · " + timeStr : dateStr;
  }

  function generateTaskId() {
    return "t_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9);
  }

  /** Only the profile that created the task can complete, edit, or delete it (same account + profile). */
  function canModifyTask(task, user, profileId) {
    if (!task || !user || !profileId) return false;
    if (task.createdBy !== user.id || task.profileId !== profileId) return false;
    if (task.groupId) {
      return !!(user.groupId && task.groupId === user.groupId);
    }
    return true;
  }

  function tickClock() {
    var now = new Date();
    if (currentDateEl) {
      currentDateEl.dateTime = toYmd(now);
      currentDateEl.textContent = formatLongDate(now);
    }
    if (currentTimeEl) {
      currentTimeEl.textContent = now.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
      });
    }

    var calToday = todayYmd();
    if (calToday !== lastKnownCalendarDate) {
      lastKnownCalendarDate = calToday;
      S.purgeExpiredTrash();
      render();
    }
  }

  function showQuoteOfDay() {
    var start = new Date(new Date().getFullYear(), 0, 0);
    var day = Math.floor((Date.now() - start.getTime()) / 86400000);
    var q = QUOTES[day % QUOTES.length];
    if (quoteTextEl) quoteTextEl.textContent = "\u201C" + q.text + "\u201D";
    if (quoteAuthorEl) quoteAuthorEl.textContent = "\u2014 " + q.author;
  }

  /** Header shows active profile (name + avatar only). */
  function updateAllHeaders(profile, account) {
    if (!profile || !account) return;
    var pairs = [
      ["headerAvatarDash", "headerNameDash"],
      ["headerAvatarMy", "headerNameMy"],
      ["headerAvatarFam", "headerNameFam"],
      ["headerAvatarMem", "headerNameMem"],
      ["headerAvatarLb", "headerNameLb"],
      ["headerAvatarSwitch", "headerNameSwitch"],
      ["headerAvatarProf", "headerNameProf"],
      ["headerAvatarRecycle", "headerNameRecycle"],
    ];
    pairs.forEach(function (ids) {
      var av = document.getElementById(ids[0]);
      var nm = document.getElementById(ids[1]);
      if (av) {
        av.textContent = "";
        av.appendChild(document.createTextNode(profile.avatar || "📚"));
      }
      if (nm) nm.textContent = profile.name;
    });
  }

  function setView(name) {
    Object.keys(views).forEach(function (key) {
      var el = views[key];
      if (!el) return;
      var show = key === name;
      el.hidden = !show;
      el.classList.toggle("is-visible", show);
    });
    navItems.forEach(function (btn) {
      var v = btn.getAttribute("data-view");
      var active = v === name;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-current", active ? "page" : "false");
    });
    closeMobileMenu();
    render();
  }

  function closeMobileMenu() {
    sidebar.classList.remove("is-open");
    sidebarOverlay.hidden = true;
    menuToggle.setAttribute("aria-expanded", "false");
  }

  function openMobileMenu() {
    sidebar.classList.add("is-open");
    sidebarOverlay.hidden = false;
    menuToggle.setAttribute("aria-expanded", "true");
  }

  function createTaskCard(task, me) {
    var sessionPid = S.getSessionProfileId();
    task = normalizeTask(task);
    var creatorProf = task.profileId ? S.getProfile(task.createdBy, task.profileId) : null;
    var creatorUser = S.getUserById(task.createdBy);
    var creatorName = creatorProf ? creatorProf.name : creatorUser ? creatorUser.name : "Unknown";
    var creatorAv = creatorProf && creatorProf.avatar ? creatorProf.avatar : creatorUser && creatorUser.avatar ? creatorUser.avatar : "👤";

    var dueStatus = deadlineCalendarStatus(task.deadline);
    var li = document.createElement("li");
    li.className = "task-card" + (task.completed ? " is-done" : "");
    if (!task.completed) {
      if (dueStatus === "overdue") li.classList.add("task-card--overdue");
      else if (dueStatus === "today") li.classList.add("task-card--due-today");
    }
    li.dataset.id = task.id;

    var check = document.createElement("input");
    check.type = "checkbox";
    check.className = "task-card__check";
    check.checked = task.completed;
    check.setAttribute("aria-label", task.completed ? "Mark incomplete" : "Mark complete");
    if (canModifyTask(task, me, sessionPid)) {
      check.addEventListener("change", function () {
        var list = S.getMyTasks(me.id, sessionPid);
        var cur = null;
        var hi;
        for (hi = 0; hi < list.length; hi++) {
          if (list[hi].id === task.id) {
            cur = normalizeTask(list[hi]);
            break;
          }
        }
        if (!cur) return;
        var nextDone = !cur.completed;
        var patch = { completed: nextDone };
        if (nextDone) patch.completedAt = new Date().toISOString();
        else patch.completedAt = null;
        S.updateTask(task.id, patch);
        render();
      });
    } else {
      check.disabled = true;
    }

    var body = document.createElement("div");
    body.className = "task-card__body";

    var creatorRow = document.createElement("div");
    creatorRow.className = "task-card__creator";
    creatorRow.setAttribute("aria-label", "Added by " + creatorName);

    var profileBlock = document.createElement("div");
    profileBlock.className = "task-card__profile";

    var cav = document.createElement("span");
    cav.className = "task-card__creator-avatar";
    cav.setAttribute("aria-hidden", "true");
    cav.textContent = creatorAv;

    var profileText = document.createElement("div");
    profileText.className = "task-card__profile-text";
    var labelAdded = document.createElement("span");
    labelAdded.className = "task-card__profile-label";
    labelAdded.textContent = "Profile";
    var cname = document.createElement("span");
    cname.className = "task-card__profile-name";
    cname.textContent = creatorName;
    profileText.appendChild(labelAdded);
    profileText.appendChild(cname);

    profileBlock.appendChild(cav);
    profileBlock.appendChild(profileText);
    creatorRow.appendChild(profileBlock);

    var badgesWrap = document.createElement("div");
    badgesWrap.className = "task-card__badges";

    if (!task.completed && dueStatus !== "unknown") {
      var dueBadge = document.createElement("span");
      dueBadge.className = "task-card__badge";
      if (dueStatus === "overdue") {
        dueBadge.classList.add("task-card__badge--overdue");
        dueBadge.textContent = "Overdue";
      } else if (dueStatus === "today") {
        dueBadge.classList.add("task-card__badge--due-today");
        dueBadge.textContent = "Due today";
      } else {
        dueBadge.classList.add("task-card__badge--upcoming");
        dueBadge.textContent = "Upcoming";
      }
      badgesWrap.appendChild(dueBadge);
    }

    if (badgesWrap.childNodes.length) creatorRow.appendChild(badgesWrap);

    var title = document.createElement("h3");
    title.className = "task-card__title";
    title.textContent = task.title;

    var meta = document.createElement("p");
    meta.className = "task-card__meta";
    var subj = document.createElement("span");
    subj.className = "task-card__subject";
    subj.textContent = task.subject;
    var due = document.createElement("span");
    due.textContent = "Due " + formatDueLine(task);
    meta.appendChild(subj);
    meta.appendChild(due);

    body.appendChild(creatorRow);
    body.appendChild(title);
    body.appendChild(meta);

    var actions = document.createElement("div");
    actions.className = "task-card__actions";
    if (canModifyTask(task, me, sessionPid)) {
      var del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn--danger";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        S.deleteTask(task.id);
        render();
      });
      actions.appendChild(del);
    }

    li.appendChild(check);
    li.appendChild(body);
    li.appendChild(actions);
    return li;
  }

  function upcomingVisible(limit) {
    var me = currentUser();
    var pid = S.getSessionProfileId();
    if (!me || !pid) return [];
    var list = S.getMyTasks(me.id, pid).map(normalizeTask);
    list = list.filter(function (x) {
      return !x.completed;
    });
    list.sort(function (a, b) {
      var c = compareDeadlines(a, b);
      if (c !== 0) return c;
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
    return list.slice(0, limit);
  }

  function trashAutoDeleteNote(task) {
    var ts = Date.parse(task.deletedAt || "");
    if (isNaN(ts)) return "";
    var expiresAt = ts + TRASH_RETENTION_MS;
    var msLeft = expiresAt - Date.now();
    var days = Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
    return "Auto-deletes in about " + days + " day(s).";
  }

  function closeRecyclePermanentDeleteConfirm() {
    pendingPermanentDeleteTaskId = null;
    if (recycleDeleteConfirmBackdrop) {
      recycleDeleteConfirmBackdrop.hidden = true;
      recycleDeleteConfirmBackdrop.setAttribute("aria-hidden", "true");
    }
  }

  function openRecyclePermanentDeleteConfirm(taskId) {
    pendingPermanentDeleteTaskId = taskId;
    if (recycleDeleteConfirmBackdrop) {
      recycleDeleteConfirmBackdrop.hidden = false;
      recycleDeleteConfirmBackdrop.setAttribute("aria-hidden", "false");
      if (recycleDeleteConfirmBtn) recycleDeleteConfirmBtn.focus();
    }
  }

  function createTrashCard(task) {
    task = normalizeTask(task);
    var li = document.createElement("li");
    li.className = "task-card task-card--trash";
    li.dataset.id = task.id;

    var body = document.createElement("div");
    body.className = "task-card__body";

    var title = document.createElement("h3");
    title.className = "task-card__title";
    title.textContent = task.title;

    var meta = document.createElement("p");
    meta.className = "task-card__meta";
    var subj = document.createElement("span");
    subj.className = "task-card__subject";
    subj.textContent = task.subject;
    var due = document.createElement("span");
    due.textContent = "Due " + formatDueLine(task);
    meta.appendChild(subj);
    meta.appendChild(due);

    var delRow = document.createElement("p");
    delRow.className = "task-card__trash-meta";
    var delTs = task.deletedAt ? Date.parse(task.deletedAt) : NaN;
    delRow.textContent = !isNaN(delTs)
      ? "Deleted " + new Date(delTs).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
      : "Deleted (date unknown)";
    var note = document.createElement("p");
    note.className = "task-card__trash-note";
    note.textContent = trashAutoDeleteNote(task);

    body.appendChild(title);
    body.appendChild(meta);
    body.appendChild(delRow);
    if (note.textContent) body.appendChild(note);

    var actions = document.createElement("div");
    actions.className = "task-card__actions";
    var purge = document.createElement("button");
    purge.type = "button";
    purge.className = "btn btn--danger";
    purge.textContent = "Delete permanently";
    purge.addEventListener("click", function () {
      openRecyclePermanentDeleteConfirm(task.id);
    });
    actions.appendChild(purge);

    li.appendChild(body);
    li.appendChild(actions);
    return li;
  }

  function renderDashboard() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;

    updateAllHeaders(prof, me);

    var inGroup = !!me.groupId;
    if (addTaskBlocked) addTaskBlocked.hidden = true;
    if (taskFormDashWrap) taskFormDashWrap.hidden = false;
    var addTaskProfHint = document.getElementById("addTaskProfileHint");
    if (addTaskProfHint && prof) addTaskProfHint.textContent = prof.name;
    var addTaskScopeHint = document.getElementById("addTaskScopeHint");
    if (addTaskScopeHint) {
      addTaskScopeHint.textContent = inGroup
        ? " New tasks are shared with your group; only this profile can complete or delete tasks they added."
        : " Tasks are only visible on this profile (not shared). Create or join a group in Profile to share new tasks.";
    }

    var group = me.groupId ? S.getGroupById(me.groupId) : null;
    if (group && groupSummaryPanel && groupSummaryText) {
      groupSummaryPanel.hidden = false;
      groupSummaryText.textContent =
        "You’re in " + group.name + " with " + group.memberIds.length + " member(s).";
    } else if (groupSummaryPanel) {
      groupSummaryPanel.hidden = true;
    }

    // Member progress (group tasks only)
    memberProgressList.innerHTML = "";
    if (!group) {
      memberProgressEmpty.hidden = false;
    } else {
      memberProgressEmpty.hidden = true;
      var todayStr = todayYmd();
      var famTasks = S.getTasks().filter(function (tk) {
        return tk.groupId === group.id;
      });
      group.memberIds.forEach(function (mid) {
        var u = S.getUserById(mid);
        if (!u) return;
        var subset = famTasks
          .filter(function (tk) {
            return tk.createdBy === mid;
          })
          .map(normalizeTask);
        var tot = subset.length;
        var dn = subset.filter(function (tk) {
          return tk.completed && taskCompletedLocalYmd(tk) === todayStr;
        }).length;
        var pcent = tot === 0 ? 0 : Math.round((dn / tot) * 100);

        var row = document.createElement("div");
        row.className = "member-progress";
        var av = document.createElement("div");
        av.className = "member-progress__avatar";
        av.textContent = u.avatar || "📚";
        var info = document.createElement("div");
        info.className = "member-progress__info";
        var nm = document.createElement("div");
        nm.className = "member-progress__name";
        nm.textContent = u.name + (mid === me.id ? " (you)" : "");
        var wrap = document.createElement("div");
        wrap.className = "member-progress__bar-wrap";
        var bar = document.createElement("div");
        bar.className = "member-progress__bar";
        bar.style.width = pcent + "%";
        wrap.appendChild(bar);
        info.appendChild(nm);
        info.appendChild(wrap);
        var st = document.createElement("div");
        st.className = "member-progress__stats";
        st.textContent = dn + "/" + tot;
        row.appendChild(av);
        row.appendChild(info);
        row.appendChild(st);
        memberProgressList.appendChild(row);
      });
    }

    dashboardTaskList.innerHTML = "";
    var preview = upcomingVisible(6);
    preview.forEach(function (task) {
      dashboardTaskList.appendChild(createTaskCard(task, me));
    });
    dashboardEmpty.hidden = preview.length > 0;
  }

  function renderMyTasks() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;
    updateAllHeaders(prof, me);
    var list = S.getMyTasks(me.id, pid).map(normalizeTask);
    var current = list.filter(function (t) {
      return !t.completed;
    });
    var done = list.filter(function (t) {
      return t.completed;
    });
    current.sort(function (a, b) {
      return compareDeadlines(a, b);
    });
    done.sort(function (a, b) {
      return compareDeadlines(a, b);
    });

    if (myTaskListCurrent) myTaskListCurrent.innerHTML = "";
    if (myTaskListCompleted) myTaskListCompleted.innerHTML = "";
    current.forEach(function (task) {
      if (myTaskListCurrent) myTaskListCurrent.appendChild(createTaskCard(task, me));
    });
    done.forEach(function (task) {
      if (myTaskListCompleted) myTaskListCompleted.appendChild(createTaskCard(task, me));
    });

    if (myEmpty) myEmpty.hidden = list.length > 0;
    if (myEmptyCurrent) myEmptyCurrent.hidden = current.length > 0;
    if (myEmptyCompleted) myEmptyCompleted.hidden = done.length > 0;
  }

  function renderGroupTasks() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;
    updateAllHeaders(prof, me);

    if (!me.groupId) {
      groupTasksNoGroup.hidden = false;
      groupTasksWithGroup.hidden = true;
      if (groupTasksSubtitle) groupTasksSubtitle.textContent = "Create or join a group from Profile";
      return;
    }

    groupTasksNoGroup.hidden = true;
    groupTasksWithGroup.hidden = false;
    var g = S.getGroupById(me.groupId);
    if (groupTasksSubtitle && g) {
      groupTasksSubtitle.textContent = g.name + " — shared tasks";
    }

    var allF = S.getGroupTasksForUser(me.id).map(normalizeTask);
    var filtered =
      groupListFilter === "mine"
        ? allF.filter(function (t) {
            return t.createdBy === me.id && t.profileId === pid;
          })
        : allF.slice();

    var currentG = filtered.filter(function (t) {
      return !t.completed;
    });
    var doneG = filtered.filter(function (t) {
      return t.completed;
    });
    currentG.sort(function (a, b) {
      return compareDeadlines(a, b);
    });
    doneG.sort(function (a, b) {
      return compareDeadlines(a, b);
    });

    if (groupTaskListCurrent) groupTaskListCurrent.innerHTML = "";
    if (groupTaskListCompleted) groupTaskListCompleted.innerHTML = "";
    currentG.forEach(function (task) {
      if (groupTaskListCurrent) groupTaskListCurrent.appendChild(createTaskCard(task, me));
    });
    doneG.forEach(function (task) {
      if (groupTaskListCompleted) groupTaskListCompleted.appendChild(createTaskCard(task, me));
    });

    if (groupEmptyCurrent) groupEmptyCurrent.hidden = currentG.length > 0;
    if (groupEmptyCompleted) groupEmptyCompleted.hidden = doneG.length > 0;
    if (groupTasksEmpty) groupTasksEmpty.hidden = filtered.length > 0;
  }

  function renderRecycleBin() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;
    S.purgeExpiredTrash();
    updateAllHeaders(prof, me);
    var trash = S.getTrashForProfile(me.id, pid).map(normalizeTask);
    trash.sort(function (a, b) {
      return (b.deletedAt || "").localeCompare(a.deletedAt || "");
    });
    if (recycleTaskList) recycleTaskList.innerHTML = "";
    trash.forEach(function (task) {
      if (recycleTaskList) recycleTaskList.appendChild(createTrashCard(task));
    });
    if (recycleEmpty) recycleEmpty.hidden = trash.length > 0;
  }

  function buildProfileAvatarGrid(selected) {
    profileAvatarGrid.innerHTML = "";
    AVATARS.forEach(function (emoji) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "avatar-option" + (emoji === selected ? " is-selected" : "");
      btn.textContent = emoji;
      btn.addEventListener("click", function () {
        var nodes = profileAvatarGrid.querySelectorAll(".avatar-option");
        for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove("is-selected");
        btn.classList.add("is-selected");
        profileAvatarInput.value = emoji;
      });
      profileAvatarGrid.appendChild(btn);
    });
    profileAvatarInput.value = selected;
  }

  function renderProfile() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;
    updateAllHeaders(prof, me);
    profileName.value = prof.name;
    buildProfileAvatarGrid(prof.avatar || "📚");
    profileSaveMsg.hidden = true;
    if (profileAddMsg) profileAddMsg.hidden = true;
    if (newProfileNameInProfile) newProfileNameInProfile.value = "";
    if (newProfileAvatarGridInProfile && newProfileAvatarInputInProfile) {
      newProfileAvatarGridInProfile.innerHTML = "";
      AVATARS.forEach(function (emoji, idx) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "avatar-option" + (idx === 0 ? " is-selected" : "");
        btn.textContent = emoji;
        btn.addEventListener("click", function () {
          var nodes = newProfileAvatarGridInProfile.querySelectorAll(".avatar-option");
          for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove("is-selected");
          btn.classList.add("is-selected");
          newProfileAvatarInputInProfile.value = emoji;
        });
        newProfileAvatarGridInProfile.appendChild(btn);
      });
      newProfileAvatarInputInProfile.value = AVATARS[0];
    }

    var g = me.groupId ? S.getGroupById(me.groupId) : null;
    if (profileGroupErr) profileGroupErr.hidden = true;
    if (g) {
      if (profileGroupIn) profileGroupIn.hidden = false;
      if (profileGroupOut) profileGroupOut.hidden = true;
      if (profileGroupName) profileGroupName.textContent = g.name;
      if (profileMemberCount) profileMemberCount.textContent = g.memberIds.length + " member(s) in this group.";
      if (addMemberUserSelect) {
        addMemberUserSelect.innerHTML = "";
        var opt0 = document.createElement("option");
        opt0.value = "";
        opt0.textContent = "Select a registered account…";
        addMemberUserSelect.appendChild(opt0);
        var allUsers = S.getUsers();
        var added = 0;
        var ui;
        for (ui = 0; ui < allUsers.length; ui++) {
          var cand = allUsers[ui];
          if (!cand || cand.id === me.id) continue;
          if (cand.groupId) continue;
          var opt = document.createElement("option");
          opt.value = cand.id;
          var label = (cand.name || "Account") + " (" + (cand.email || "") + ")";
          opt.textContent = label;
          addMemberUserSelect.appendChild(opt);
          added++;
        }
        if (addMemberHint) {
          addMemberHint.textContent = added
            ? "Pick an account registered on this device that is not already in a group."
            : "No other accounts available. Sign up with another email on this device, then add them here.";
        }
        if (btnAddMember) btnAddMember.disabled = added === 0;
      }
    } else {
      if (profileGroupIn) profileGroupIn.hidden = true;
      if (profileGroupOut) profileGroupOut.hidden = false;
    }
  }

  function createLeaderboardPodiumCell(row, rank, tier) {
    var cell = document.createElement("div");
    cell.className = "leaderboard-podium__cell";
    if (!row) {
      cell.classList.add("leaderboard-podium__cell--empty");
      cell.setAttribute("aria-hidden", "true");
      return cell;
    }

    var card = document.createElement("article");
    card.className = "leaderboard-podium__card leaderboard-podium__card--" + tier;
    card.setAttribute("aria-label", "Rank " + rank + ", " + row.name);

    var medal = document.createElement("span");
    medal.className = "leaderboard-podium__medal";
    medal.textContent = "#" + rank;

    var av = document.createElement("div");
    av.className = "leaderboard-podium__avatar";
    av.setAttribute("aria-hidden", "true");
    av.textContent = row.avatar;

    var nm = document.createElement("div");
    nm.className = "leaderboard-podium__name";
    nm.textContent = row.name;

    var sc = document.createElement("div");
    sc.className = "leaderboard-podium__score";
    sc.textContent = formatLeaderboardScore(row.score) + " pts";

    card.appendChild(medal);
    card.appendChild(av);
    card.appendChild(nm);
    card.appendChild(sc);
    cell.appendChild(card);
    return cell;
  }

  function renderLeaderboard() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;

    updateAllHeaders(prof, me);

    var container = document.getElementById("leaderboardList");
    var emptyEl = document.getElementById("leaderboardEmpty");
    var panel = document.getElementById("leaderboardPanel");
    var podiumEl = document.getElementById("leaderboardPodium");
    if (!container || !emptyEl || !panel) return;

    var gid = me.groupId;
    if (!gid) {
      panel.hidden = true;
      emptyEl.hidden = false;
      emptyEl.textContent = "Join a group in Profile to see the leaderboard.";
      container.innerHTML = "";
      if (podiumEl) {
        podiumEl.hidden = true;
        podiumEl.innerHTML = "";
      }
      return;
    }

    panel.hidden = false;
    emptyEl.hidden = true;

    var groupTasksLb = S.getTasks()
      .filter(function (t) {
        return t.groupId === gid;
      })
      .map(normalizeTask);

    var group = S.getGroupById(gid);
    var rows = [];
    (group && group.memberIds ? group.memberIds : []).forEach(function (mid) {
      var u = S.getUserById(mid);
      if (!u || !u.profiles) return;
      u.profiles.forEach(function (pr) {
        var mine = groupTasksLb.filter(function (t) {
          return t.createdBy === mid && t.profileId === pr.id;
        });
        var m = buildLeaderboardMetrics(mine);
        rows.push({
          userId: mid,
          profileId: pr.id,
          name: pr.name || "Profile",
          avatar: pr.avatar || "📚",
          total: m.total,
          completedCount: m.completedCount,
          completionRate: m.completionRate,
          onTimeCount: m.onTimeCount,
          streak: m.streak,
          score: m.score,
        });
      });
    });

    rows.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.name).localeCompare(String(b.name));
    });

    if (podiumEl) {
      podiumEl.innerHTML = "";
      if (rows.length) {
        podiumEl.hidden = false;
        var inner = document.createElement("div");
        var top = rows.slice(0, 3);
        var r1 = top[0];
        var r2 = top[1];
        var r3 = top[2];
        if (rows.length === 1) {
          inner.className = "leaderboard-podium__inner leaderboard-podium__inner--solo";
          inner.appendChild(createLeaderboardPodiumCell(r1, 1, "gold"));
        } else {
          inner.className = "leaderboard-podium__inner";
          inner.appendChild(createLeaderboardPodiumCell(r2, 2, "silver"));
          inner.appendChild(createLeaderboardPodiumCell(r1, 1, "gold"));
          inner.appendChild(createLeaderboardPodiumCell(r3, 3, "bronze"));
        }
        podiumEl.appendChild(inner);
      } else {
        podiumEl.hidden = true;
      }
    }

    container.innerHTML = "";
    rows.forEach(function (row, index) {
      var rank = index + 1;
      var isYou = row.userId === me.id && row.profileId === pid;
      var li = document.createElement("li");
      li.className = "leaderboard-card";
      if (rank === 1) li.classList.add("leaderboard-card--gold");
      else if (rank === 2) li.classList.add("leaderboard-card--silver");
      else if (rank === 3) li.classList.add("leaderboard-card--bronze");
      if (isYou) li.classList.add("leaderboard-card--you");

      var topRow = document.createElement("div");
      topRow.className = "leaderboard-card__top";

      var rankEl = document.createElement("span");
      rankEl.className = "leaderboard-card__rank";
      rankEl.textContent = String(rank);
      rankEl.setAttribute("aria-label", "Rank " + rank);

      var av = document.createElement("span");
      av.className = "leaderboard-card__avatar";
      av.setAttribute("aria-hidden", "true");
      av.textContent = row.avatar;

      var headText = document.createElement("div");
      headText.className = "leaderboard-card__head-text";
      var nm = document.createElement("span");
      nm.className = "leaderboard-card__name";
      nm.textContent = row.name;
      headText.appendChild(nm);
      if (isYou) {
        var youPill = document.createElement("span");
        youPill.className = "leaderboard-card__you";
        youPill.textContent = "You";
        headText.appendChild(youPill);
      }

      var scoreBlock = document.createElement("div");
      scoreBlock.className = "leaderboard-card__score-block";
      var scoreLabel = document.createElement("span");
      scoreLabel.className = "leaderboard-card__score-label";
      scoreLabel.textContent = "Score";
      var scoreVal = document.createElement("span");
      scoreVal.className = "leaderboard-card__score-val";
      scoreVal.textContent = formatLeaderboardScore(row.score);
      scoreBlock.appendChild(scoreLabel);
      scoreBlock.appendChild(scoreVal);

      topRow.appendChild(rankEl);
      topRow.appendChild(av);
      topRow.appendChild(headText);
      topRow.appendChild(scoreBlock);

      var pct = Math.min(100, Math.max(0, row.completionRate));
      var progress = document.createElement("div");
      progress.className = "leaderboard-card__progress";
      var progTrack = document.createElement("div");
      progTrack.className = "leaderboard-card__progress-track";
      var progFill = document.createElement("div");
      progFill.className = "leaderboard-card__progress-fill";
      progFill.style.width = formatLeaderboardPct(pct) + "%";
      progTrack.appendChild(progFill);
      var progMeta = document.createElement("div");
      progMeta.className = "leaderboard-card__progress-meta";
      var progLbl = document.createElement("span");
      progLbl.textContent = "Completion";
      var progNum = document.createElement("span");
      progNum.className = "leaderboard-card__progress-pct";
      progNum.textContent = formatLeaderboardPct(row.completionRate) + "%";
      progMeta.appendChild(progLbl);
      progMeta.appendChild(progNum);
      progress.appendChild(progMeta);
      progress.appendChild(progTrack);

      var stats = document.createElement("div");
      stats.className = "leaderboard-card__stats";
      var stDone = document.createElement("span");
      stDone.className = "leaderboard-card__stat";
      var stDoneStrong = document.createElement("strong");
      stDoneStrong.textContent = String(row.completedCount);
      stDone.appendChild(stDoneStrong);
      stDone.appendChild(document.createTextNode(" / " + row.total + " tasks done"));
      var stFire = document.createElement("span");
      stFire.className = "leaderboard-card__stat leaderboard-card__stat--streak";
      stFire.textContent = "\uD83D\uDD25 " + row.streak + " day streak";

      stats.appendChild(stDone);
      stats.appendChild(stFire);

      li.appendChild(topRow);
      li.appendChild(progress);
      li.appendChild(stats);
      container.appendChild(li);
    });

    if (!rows.length) {
      panel.hidden = true;
      emptyEl.hidden = false;
      emptyEl.textContent = "No profiles in your group yet.";
      if (podiumEl) {
        podiumEl.hidden = true;
        podiumEl.innerHTML = "";
      }
    }
  }

  function renderMembers() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;

    updateAllHeaders(prof, me);

    var container = document.getElementById("membersDirectory");
    var emptyEl = document.getElementById("membersEmpty");
    if (!container) return;

    var groups = S.getGroups().slice();
    groups.sort(function (a, b) {
      var mineA = me.groupId === a.id ? 0 : 1;
      var mineB = me.groupId === b.id ? 0 : 1;
      if (mineA !== mineB) return mineA - mineB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    container.innerHTML = "";

    if (!groups.length) {
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    groups.forEach(function (g) {
      var panel = document.createElement("article");
      panel.className = "members-group";
      if (me.groupId === g.id) panel.classList.add("members-group--yours");

      var head = document.createElement("div");
      head.className = "members-group__head";

      var title = document.createElement("h2");
      title.className = "members-group__title";
      title.textContent = g.name || "Group";

      head.appendChild(title);

      if (me.groupId === g.id) {
        var pill = document.createElement("span");
        pill.className = "members-group__pill";
        pill.textContent = "Your group";
        head.appendChild(pill);
      }

      var list = document.createElement("ul");
      list.className = "members-group__list";
      list.setAttribute("aria-label", "Profiles in this group");

      var mids = g.memberIds || [];
      mids.forEach(function (mid) {
        var u = S.getUserById(mid);
        if (!u || !u.profiles || !u.profiles.length) return;

        u.profiles.forEach(function (p) {
          var li = document.createElement("li");
          li.className = "members-group__profile";

          var av = document.createElement("span");
          av.className = "members-group__profile-av";
          av.setAttribute("aria-hidden", "true");
          av.textContent = p.avatar || "📚";

          var nm = document.createElement("span");
          nm.className = "members-group__profile-name";
          nm.textContent = p.name || "Profile";

          var isYou = mid === me.id && p.id === pid;
          if (isYou) {
            var you = document.createElement("span");
            you.className = "members-group__you-pill";
            you.textContent = "You";
            li.appendChild(av);
            li.appendChild(nm);
            li.appendChild(you);
          } else {
            li.appendChild(av);
            li.appendChild(nm);
          }

          list.appendChild(li);
        });
      });

      panel.appendChild(head);
      if (!list.children.length) {
        var noProf = document.createElement("p");
        noProf.className = "panel__hint";
        noProf.textContent = "No profiles in this group yet.";
        panel.appendChild(noProf);
      } else {
        panel.appendChild(list);
      }
      container.appendChild(panel);
    });
  }

  function renderSwitchProfile() {
    var me = currentUser();
    var prof = currentProfile();
    var pid = S.getSessionProfileId();
    if (!me || !prof || !pid) return;
    updateAllHeaders(prof, me);

    var grid = document.getElementById("switchProfileGrid");
    var empty = document.getElementById("switchProfileEmpty");
    if (!grid || !empty) return;

    grid.innerHTML = "";
    var list = me.profiles || [];
    if (!list.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    list.forEach(function (p) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "switch-profile-tile" + (p.id === pid ? " is-active" : "");
      btn.setAttribute("aria-label", "Switch to profile " + (p.name || "Profile"));

      var av = document.createElement("span");
      av.className = "switch-profile-tile__avatar";
      av.setAttribute("aria-hidden", "true");
      av.textContent = p.avatar || "📚";

      var nm = document.createElement("span");
      nm.className = "switch-profile-tile__name";
      nm.textContent = p.name || "Profile";

      btn.appendChild(av);
      btn.appendChild(nm);

      if (p.id === pid) {
        var pill = document.createElement("span");
        pill.className = "switch-profile-tile__pill";
        pill.textContent = "Current";
        btn.appendChild(pill);
      } else {
        btn.addEventListener("click", function () {
          window.location.href = "profiles.html";
        });
      }

      grid.appendChild(btn);
    });
  }

  function render() {
    syncDashboardMetrics();
    var me = currentUser();
    var active = document.querySelector(".nav-item.is-active");
    var v = active && active.getAttribute("data-view");
    if (v === "dashboard") renderDashboard();
    else if (v === "myTasks") renderMyTasks();
    else if (v === "groupTasks") renderGroupTasks();
    else if (v === "recycleBin") renderRecycleBin();
    else if (v === "members") renderMembers();
    else if (v === "leaderboard") renderLeaderboard();
    else if (v === "switchProfile") renderSwitchProfile();
    else if (v === "profile") renderProfile();
    else renderDashboard();
  }

  // --- Events ---
  navItems.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var v = btn.getAttribute("data-view");
      if (v && views[v]) setView(v);
    });
  });

  menuToggle.addEventListener("click", function () {
    var open = menuToggle.getAttribute("aria-expanded") === "true";
    if (open) closeMobileMenu();
    else openMobileMenu();
  });
  sidebarOverlay.addEventListener("click", closeMobileMenu);

  document.querySelectorAll("[data-jump]").forEach(function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      var target = el.getAttribute("data-jump");
      if (target && views[target]) setView(target);
    });
  });

  document.querySelectorAll(".filter-chip").forEach(function (chip) {
    chip.addEventListener("click", function () {
      document.querySelectorAll(".filter-chip").forEach(function (c) {
        c.classList.remove("is-active");
        c.setAttribute("aria-selected", "false");
      });
      chip.classList.add("is-active");
      chip.setAttribute("aria-selected", "true");
      groupListFilter = chip.getAttribute("data-filter") === "mine" ? "mine" : "all";
      renderGroupTasks();
    });
  });

  btnLogout.addEventListener("click", function () {
    S.clearSession();
    window.location.href = "login.html";
  });

  if (recycleDeleteCancelBtn) {
    recycleDeleteCancelBtn.addEventListener("click", function () {
      closeRecyclePermanentDeleteConfirm();
    });
  }
  if (recycleDeleteConfirmBtn) {
    recycleDeleteConfirmBtn.addEventListener("click", function () {
      if (!pendingPermanentDeleteTaskId) return;
      S.permanentlyDeleteFromTrash(pendingPermanentDeleteTaskId);
      closeRecyclePermanentDeleteConfirm();
      render();
    });
  }
  if (recycleDeleteConfirmBackdrop) {
    recycleDeleteConfirmBackdrop.addEventListener("click", function (e) {
      if (e.target === recycleDeleteConfirmBackdrop) closeRecyclePermanentDeleteConfirm();
    });
    var recycleConfirmModal = recycleDeleteConfirmBackdrop.querySelector(".confirm-modal");
    if (recycleConfirmModal) {
      recycleConfirmModal.addEventListener("click", function (e) {
        e.stopPropagation();
      });
    }
  }
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!recycleDeleteConfirmBackdrop || recycleDeleteConfirmBackdrop.hidden) return;
    e.preventDefault();
    closeRecyclePermanentDeleteConfirm();
  });

  taskFormDash.addEventListener("submit", function (e) {
    e.preventDefault();
    var me = currentUser();
    var prof = currentProfile();
    if (!me || !prof) return;

    var fd = new FormData(taskFormDash);
    var title = String(fd.get("title") || "");
    var subject = String(fd.get("subject") || "");
    var deadline = String(fd.get("deadline") || "");
    var deadlineTime = normalizeDeadlineTime(fd.get("deadlineTime"));
    if (!title.trim() || !subject.trim() || !deadline) return;

    var pid = S.getSessionProfileId();
    if (!pid) return;

    var task = {
      id: generateTaskId(),
      title: title.trim(),
      subject: subject.trim(),
      deadline: deadline,
      deadlineTime: deadlineTime,
      completed: false,
      createdBy: me.id,
      profileId: pid,
      groupId: me.groupId || null,
      createdAt: new Date().toISOString(),
    };
    S.addTask(task);
    taskFormDash.reset();
    var di = taskFormDash.querySelector('input[name="deadline"]');
    var ti = taskFormDash.querySelector('input[name="deadlineTime"]');
    if (di) di.value = todayYmd();
    if (ti) ti.value = "";
    render();
  });

  profileForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var me = currentUser();
    var pid = S.getSessionProfileId();
    if (!me || !pid) return;
    var name = String(profileName.value || "").trim();
    var avatar = String(profileAvatarInput.value || "").trim() || "📚";
    if (!name) return;
    S.updateSubProfile(me.id, pid, { name: name, avatar: avatar });
    profileSaveMsg.textContent = "Profile saved.";
    profileSaveMsg.hidden = false;
    render();
  });

  function bindPinDigits(el) {
    if (!el) return;
    el.addEventListener("input", function () {
      el.value = String(el.value || "").replace(/\D/g, "").slice(0, 6);
    });
  }
  if (addProfileFormInProfile) {
    bindPinDigits(document.getElementById("newProfilePinInProfile"));
    bindPinDigits(document.getElementById("newProfilePinConfirmInProfile"));
  }
  bindPinDigits(document.getElementById("changePinCurrent"));
  bindPinDigits(document.getElementById("changePinNew"));
  bindPinDigits(document.getElementById("changePinConfirm"));

  if (addProfileFormInProfile) {
    addProfileFormInProfile.addEventListener("submit", function (e) {
      e.preventDefault();
      var me = currentUser();
      if (!me) return;
      var name = String((newProfileNameInProfile && newProfileNameInProfile.value) || "").trim();
      var avatar = String((newProfileAvatarInputInProfile && newProfileAvatarInputInProfile.value) || "").trim() || "📚";
      var pinEl = document.getElementById("newProfilePinInProfile");
      var pin2El = document.getElementById("newProfilePinConfirmInProfile");
      S.addProfile(me.id, {
        name: name,
        avatar: avatar,
        profilePin: pinEl ? pinEl.value : "",
        profilePinConfirm: pin2El ? pin2El.value : "",
      }).then(function (res) {
        if (profileAddMsg) {
          if (!res.ok) {
            profileAddMsg.textContent = res.error || "Could not create profile.";
          } else {
            profileAddMsg.textContent = "Profile added. Use Switch profile to open it.";
          }
          profileAddMsg.hidden = false;
        }
        if (res.ok) renderProfile();
      });
    });
  }

  var btnSaveLoginCode = document.getElementById("btnSaveLoginCode");
  var changePinMsg = document.getElementById("changePinMsg");
  if (btnSaveLoginCode) {
    btnSaveLoginCode.addEventListener("click", function () {
      var me = currentUser();
      var pid = S.getSessionProfileId();
      if (!me || !pid) return;
      var cur = document.getElementById("changePinCurrent");
      var nw = document.getElementById("changePinNew");
      var cf = document.getElementById("changePinConfirm");
      if (changePinMsg) changePinMsg.hidden = true;
      S.changeProfileLockCode(
        me.id,
        pid,
        cur ? cur.value : "",
        nw ? nw.value : "",
        cf ? cf.value : ""
      ).then(function (res) {
        if (changePinMsg) {
          changePinMsg.hidden = false;
          if (!res.ok) {
            changePinMsg.textContent = res.error || "Could not update code.";
          } else {
            changePinMsg.textContent = "Login code updated.";
            if (cur) cur.value = "";
            if (nw) nw.value = "";
            if (cf) cf.value = "";
          }
        }
      });
    });
  }

  btnCreateGroup.addEventListener("click", function () {
    if (profileGroupErr) profileGroupErr.hidden = true;
    var me = currentUser();
    if (!me) return;
    var nameEl = document.getElementById("createGroupName");
    var res = S.createGroup(me.id, nameEl ? nameEl.value : "");
    if (!res.ok) {
      if (profileGroupErr) {
        profileGroupErr.textContent = res.error || "Could not create group.";
        profileGroupErr.hidden = false;
      }
      return;
    }
    if (nameEl) nameEl.value = "";
    render();
  });

  if (btnAddMember) {
    btnAddMember.addEventListener("click", function () {
      if (profileGroupErr) profileGroupErr.hidden = true;
      var me = currentUser();
      if (!me || !addMemberUserSelect) return;
      var targetId = String(addMemberUserSelect.value || "").trim();
      if (!targetId) {
        if (profileGroupErr) {
          profileGroupErr.textContent = "Choose an account to add.";
          profileGroupErr.hidden = false;
        }
        return;
      }
      var res = S.addMemberToGroup(me.id, targetId);
      if (!res.ok) {
        if (profileGroupErr) {
          profileGroupErr.textContent = res.error || "Could not add member.";
          profileGroupErr.hidden = false;
        }
        return;
      }
      addMemberUserSelect.value = "";
      render();
    });
  }

  btnLeaveGroup.addEventListener("click", function () {
    if (!confirm("Leave this group? You can be added again later if someone in the group invites you.")) return;
    var me = currentUser();
    if (!me) return;
    S.leaveGroup(me.id);
    render();
  });

  function init() {
    S.purgeExpiredTrash();
    showQuoteOfDay();
    tickClock();
    setInterval(tickClock, 1000);
    setInterval(function () {
      S.purgeExpiredTrash();
      var act = document.querySelector(".nav-item.is-active");
      if (act && act.getAttribute("data-view") === "recycleBin") renderRecycleBin();
    }, 60 * 60 * 1000);

    var di = taskFormDash.querySelector('input[name="deadline"]');
    var ti = taskFormDash.querySelector('input[name="deadlineTime"]');
    if (di) di.value = todayYmd();
    if (ti) ti.value = "";

    setView("dashboard");
  }

  init();
})();
