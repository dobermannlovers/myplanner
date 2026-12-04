"use strict";

const STORE_KEY = "myplanner-data-v1";
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const MIN_SLOT_MIN = 30;

let data = null;
const ui = {
  view: "today",
  weekStart: null,
  filters: { subject: "", topic: "", hideDone: false },
  openPlan: null,
  editingClass: null
};

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "checked") el.checked = true;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(9)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

function pad(n) { return String(n).padStart(2, "0"); }
function fmtDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function todayStr() { return fmtDate(new Date()); }
function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return fmtDate(d); }
function mondayOf(s) { return addDays(s, -((parseDate(s).getDay() + 6) % 7)); }
function toMin(t) { const [a, b] = t.split(":").map(Number); return a * 60 + b; }
function fromMin(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
function humanDate(s) { return parseDate(s).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }); }
function shortDate(s) { return parseDate(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); }
function daysUntil(s) { return Math.round((parseDate(s) - parseDate(todayStr())) / 86400000); }
function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }

const PALETTE = ["#7c5cff", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#14b8a6", "#8b5cf6", "#f97316", "#64748b"];

function allSubjects() {
  const s = new Set();
  data.timetable.forEach(c => c.subject && s.add(c.subject));
  data.exercises.forEach(x => x.subject && s.add(x.subject));
  data.events.forEach(e => e.subject && s.add(e.subject));
  return [...s].sort();
}

function subjectColor(name) {
  const list = allSubjects();
  const i = list.indexOf(name);
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}

function save() { localStorage.setItem(STORE_KEY, JSON.stringify(data)); }

function load() {
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (err) { stored = null; }
  const seed = window.DEFAULT_DATA;
  if (!stored) {
    data = JSON.parse(JSON.stringify(seed));
    save();
    return;
  }
  if ((seed.seedVersion || 0) > (stored.seedVersion || 0)) {
    const have = new Set(stored.exercises.map(x => x.id));
    seed.exercises.forEach(ex => {
      if (!have.has(ex.id)) stored.exercises.push(JSON.parse(JSON.stringify(ex)));
    });
    const haveSched = new Set((stored.schedule || []).map(x => x.id));
    (seed.schedule || []).forEach(c => {
      if (!haveSched.has(c.id)) stored.schedule.push(JSON.parse(JSON.stringify(c)));
    });
    const haveEv = new Set((stored.events || []).map(x => x.id));
    (seed.events || []).forEach(ev => {
      if (!haveEv.has(ev.id)) stored.events.push(JSON.parse(JSON.stringify(ev)));
    });
    const havePlans = new Set((stored.plans || []).map(x => x.id));
    (seed.plans || []).forEach(p => {
      if (!havePlans.has(p.id)) stored.plans.push(JSON.parse(JSON.stringify(p)));
    });
    if (Array.isArray(seed.removedPlans)) {
      stored.plans = stored.plans.filter(p => !seed.removedPlans.includes(p.id));
    }
    stored.seedVersion = seed.seedVersion;
  }
  stored.settings = Object.assign(
    { weekdayStart: "17:00", weekdayEnd: "21:30", weekendStart: "10:00", weekendEnd: "18:00" },
    stored.settings || {}
  );
  ["timetable", "events", "exercises", "plans", "schedule"].forEach(k => { if (!Array.isArray(stored[k])) stored[k] = []; });
  data = stored;
  save();
}

function studyWindow(dateStr) {
  const dow = parseDate(dateStr).getDay();
  const s = data.settings;
  return (dow === 0 || dow === 6)
    ? { start: s.weekendStart, end: s.weekendEnd }
    : { start: s.weekdayStart, end: s.weekdayEnd };
}

function classesOn(dateStr) {
  const dow = parseDate(dateStr).getDay();
  return data.timetable
    .filter(c => c.day === dow)
    .concat((data.schedule || []).filter(c => c.date === dateStr))
    .sort((a, b) => toMin(a.start) - toMin(b.start));
}

function freeSlots(dateStr) {
  const win = studyWindow(dateStr);
  if (!win.start || !win.end || toMin(win.end) - toMin(win.start) < MIN_SLOT_MIN) return [];
  const busy = classesOn(dateStr)
    .map(c => [toMin(c.start), toMin(c.end)])
    .sort((a, b) => a[0] - b[0]);
  const slots = [];
  let cursor = toMin(win.start);
  for (const [s, e] of busy) {
    if (s - cursor >= MIN_SLOT_MIN) slots.push({ start: fromMin(cursor), end: fromMin(s) });
    if (e > cursor) cursor = e;
  }
  if (toMin(win.end) - cursor >= MIN_SLOT_MIN) slots.push({ start: fromMin(cursor), end: win.end });
  return slots;
}

function exercisePool(subject) {
  return data.exercises.filter(x => x.subject === subject && !x.done);
}

function generatePlan(opts) {
  const pool = data.exercises.filter(x =>
    x.subject === opts.subject &&
    !x.done &&
    (!opts.topics || !opts.topics.length || opts.topics.includes(x.topic)));
  const assignments = [];
  const plannedSoFar = () => assignments.reduce((n, a) => n + a.exerciseIds.length, 0);
  const perDay = ds => {
    const dov = opts.dateOverrides;
    if (dov && dov[ds] != null) return dov[ds];
    const ov = opts.dayOverrides;
    const dow = parseDate(ds).getDay();
    return (ov && ov[dow] != null) ? ov[dow] : opts.perSession;
  };
  let d = opts.startDate;
  while (d < opts.testDate && plannedSoFar() < pool.length) {
    const slots = freeSlots(d).sort((a, b) =>
      (toMin(b.end) - toMin(b.start)) - (toMin(a.end) - toMin(a.start)));
    if (slots.length) {
      const s = slots[0];
      assignments.push({
        date: d,
        start: s.start,
        end: s.end,
        exerciseIds: pool.slice(plannedSoFar(), plannedSoFar() + perDay(d)).map(x => x.id)
      });
    }
    d = addDays(d, 1);
  }
  return {
    id: uid(),
    subject: opts.subject,
    goal: opts.goal,
    testDate: opts.testDate,
    perSession: opts.perSession,
    startDate: opts.startDate,
    assignments,
    planned: plannedSoFar(),
    total: pool.length,
    active: true,
    createdAt: Date.now()
  };
}

function planProgress(p) {
  const exs = p.assignments
    .flatMap(a => a.exerciseIds)
    .map(id => data.exercises.find(x => x.id === id))
    .filter(Boolean);
  return { done: exs.filter(x => x.done).length, total: exs.length };
}

function card(title, ...children) {
  return h("section", { class: "card" }, h("h2", {}, title), ...children);
}

function difficultyDots(d) {
  return h("span", { class: "dots", title: "difficulty " + d + "/3" },
    [1, 2, 3].map(i => h("span", { class: "dot-s" + (i <= d ? " on" : "") })));
}

function exerciseRow(ex, extra) {
  return h("div", { class: "ex-row" + (ex.done ? " done" : "") },
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: ex.done, onchange: () => { ex.done = !ex.done; save(); render(); } }),
      h("span")),
    h("div", { class: "ex-main" },
      h("div", { class: "ex-statement" }, ex.statement),
      h("div", { class: "ex-meta" },
        h("span", { class: "chip" }, ex.topic),
        difficultyDots(ex.difficulty),
        ex.answer ? h("details", { class: "answer" }, h("summary", {}, "answer"), h("span", {}, ex.answer)) : null)),
    extra || null);
}

function classRow(c) {
  return h("div", { class: "row" },
    h("span", { class: "time" }, c.start + " – " + c.end),
    h("span", { class: "dot", style: "background:" + subjectColor(c.subject) }),
    h("span", { class: "grow" }, c.label || c.subject),
    c.subject && c.label ? h("span", { class: "chip" }, c.subject) : null,
    c.room ? h("span", { class: "chip muted" }, c.room) : null);
}

function eventRow(ev) {
  const n = daysUntil(ev.date);
  return h("div", { class: "row" },
    h("span", { class: "time" }, shortDate(ev.date)),
    h("span", { class: "chip " + ev.type }, ev.type),
    h("span", { class: "grow" }, ev.title),
    ev.subject ? h("span", { class: "chip" }, ev.subject) : null,
    h("span", { class: "muted" }, n === 0 ? "today" : "in " + n + " day" + (n === 1 ? "" : "s")));
}

function sessionBlock(plan, a) {
  const exs = a.exerciseIds.map(id => data.exercises.find(x => x.id === id)).filter(Boolean);
  return h("div", { class: "session" },
    h("div", { class: "session-head" },
      h("span", { class: "time" }, a.start + " – " + a.end),
      h("span", { class: "chip" }, plan.subject),
      h("span", { class: "grow" }, plan.goal)),
    exs.length ? exs.map(ex => exerciseRow(ex)) : h("p", { class: "empty" }, "Exercises were removed from the bank."));
}

function renderToday(root) {
  const t = todayStr();
  const dow = parseDate(t).getDay();
  const classes = classesOn(t);
  const sessions = [];
  data.plans.filter(p => p.active).forEach(p => p.assignments.forEach(a => {
    if (a.date === t) sessions.push({ plan: p, a });
  }));
  sessions.sort((x, y) => toMin(x.a.start) - toMin(y.a.start));
  const upcoming = data.events.filter(e => e.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 8);

  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Today"), h("p", { class: "sub" }, humanDate(t)))));

  const grid = h("div", { class: "grid-2" });
  grid.append(card("Classes today",
    classes.length ? classes.map(c => classRow(c)) : h("p", { class: "empty" }, "No classes today.")));
  grid.append(card("Coming up",
    upcoming.length ? upcoming.map(eventRow) : h("p", { class: "empty" }, "No tests or deadlines yet. Add them in Tests & deadlines.")));
  root.append(grid);

  root.append(card("Revision for today",
    sessions.length ? sessions.map(s => sessionBlock(s.plan, s.a)) : h("div", { class: "empty" },
      h("p", {}, "Nothing planned for today."),
      h("button", { class: "btn", onclick: () => { ui.view = "revision"; render(); } }, "Create a revision plan"))));
}

function renderWeek(root) {
  const start = ui.weekStart || mondayOf(todayStr());
  ui.weekStart = start;
  root.append(h("div", { class: "page-head" },
    h("div", {},
      h("h1", {}, "Week"),
      h("p", { class: "sub" }, shortDate(start) + " → " + shortDate(addDays(start, 6)))),
    h("div", { class: "btns" },
      h("button", { class: "btn ghost", onclick: () => { ui.weekStart = addDays(ui.weekStart, -7); render(); } }, "←"),
      h("button", { class: "btn ghost", onclick: () => { ui.weekStart = mondayOf(todayStr()); render(); } }, "This week"),
      h("button", { class: "btn ghost", onclick: () => { ui.weekStart = addDays(ui.weekStart, 7); render(); } }, "→"))));

  const grid = h("div", { class: "week-grid" });
  for (let i = 0; i < 7; i++) {
    const ds = addDays(start, i);
    const dow = parseDate(ds).getDay();
    const isToday = ds === todayStr();
    const classes = classesOn(ds);
    const sessions = [];
    data.plans.filter(p => p.active).forEach(p => p.assignments.forEach(a => {
      if (a.date === ds) sessions.push(a);
    }));
    sessions.sort((a, b) => toMin(a.start) - toMin(b.start));
    const events = data.events.filter(e => e.date === ds);
    grid.append(h("div", { class: "day-col" + (isToday ? " today" : "") },
      h("div", { class: "day-head" }, DAY_NAMES[dow], h("span", { class: "muted small" }, " " + ds.slice(8) + "/" + ds.slice(5, 7))),
      events.map(ev => h("div", { class: "chip event " + ev.type, title: ev.title }, ev.title)),
      classes.map(c => h("div", { class: "class-chip", style: "border-left-color:" + subjectColor(c.subject) },
        h("b", {}, c.start), " ", c.label || c.subject)),
      sessions.map(a => h("div", { class: "class-chip plan" },
        h("b", {}, a.start), " Revision · ", a.exerciseIds.length + " ex")),
      (!classes.length && !sessions.length && !events.length) ? h("div", { class: "muted small" }, "—") : null));
  }
  root.append(grid);
}

function daySelect(id, value) {
  const s = h("select", { id });
  DAY_ORDER.forEach(d => s.append(h("option", { value: d }, DAY_NAMES[d])));
  s.value = String(value == null ? 1 : value);
  return s;
}

function editClass(c) {
  ui.editingClass = c.id;
  document.getElementById("f-day").value = String(c.day);
  document.getElementById("f-start").value = c.start;
  document.getElementById("f-end").value = c.end;
  document.getElementById("f-subject").value = c.subject;
  document.getElementById("f-label").value = c.label || "";
  document.getElementById("f-room").value = c.room || "";
  document.getElementById("f-submit").textContent = "Save changes";
  document.getElementById("f-cancel").classList.remove("hidden");
  window.scrollTo(0, 0);
}

function cancelEditClass() {
  ui.editingClass = null;
  render();
}

function submitClass(e) {
  e.preventDefault();
  const g = id => document.getElementById(id).value.trim();
  const start = g("f-start");
  const end = g("f-end");
  if (!start || !end || toMin(end) <= toMin(start)) { alert("Check the times: end must be after start."); return; }
  const cls = {
    id: ui.editingClass || uid(),
    day: Number(g("f-day")),
    start,
    end,
    subject: g("f-subject") || "Class",
    label: g("f-label"),
    room: g("f-room")
  };
  const i = data.timetable.findIndex(c => c.id === cls.id);
  if (i >= 0) data.timetable[i] = cls; else data.timetable.push(cls);
  ui.editingClass = null;
  save();
  render();
}

function renderTimetable(root) {
  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Timetable"),
      h("p", { class: "sub" }, "Your weekly classes. Revision free slots are computed from these plus your study hours."))));

  root.append(h("form", { class: "card form-grid", onsubmit: submitClass },
    h("h2", {}, ui.editingClass ? "Edit class" : "Add a class"),
    h("div", { class: "form-grid-4" },
      h("label", {}, "Day", daySelect("f-day", null)),
      h("label", {}, "Start", h("input", { id: "f-start", type: "time", required: true })),
      h("label", {}, "End", h("input", { id: "f-end", type: "time", required: true })),
      h("label", {}, "Subject", h("input", { id: "f-subject", list: "subjects", placeholder: "Maths" }))),
    h("div", { class: "form-grid-4" },
      h("label", {}, "Label (optional)", h("input", { id: "f-label", placeholder: "Maths lecture" })),
      h("label", {}, "Room (optional)", h("input", { id: "f-room", placeholder: "B102" }))),
    h("div", { class: "btns" },
      h("button", { class: "btn", id: "f-submit", type: "submit" }, ui.editingClass ? "Save changes" : "Add class"),
      h("button", { class: "btn ghost hidden", id: "f-cancel", type: "button", onclick: cancelEditClass }, "Cancel")),
    h("datalist", { id: "subjects" }, allSubjects().map(s => h("option", { value: s })))));

  const list = h("section", { class: "card" }, h("h2", {}, "Weekly classes"));
  DAY_ORDER.forEach(d => {
    const cls = data.timetable.filter(c => c.day === d).sort((a, b) => toMin(a.start) - toMin(b.start));
    list.append(h("div", { class: "day-group" },
      h("h3", {}, DAY_NAMES[d]),
      cls.length ? cls.map(c => h("div", { class: "row" },
        h("span", { class: "time" }, c.start + " – " + c.end),
        h("span", { class: "dot", style: "background:" + subjectColor(c.subject) }),
        h("span", { class: "grow" }, c.label || c.subject),
        c.subject && c.label ? h("span", { class: "chip" }, c.subject) : null,
        c.room ? h("span", { class: "chip muted" }, c.room) : null,
        h("button", { class: "btn tiny ghost", onclick: () => editClass(c) }, "Edit"),
        h("button", { class: "btn tiny danger", onclick: () => {
          if (confirm("Delete this class?")) {
            data.timetable = data.timetable.filter(x => x.id !== c.id);
            save();
            render();
          }
        } }, "✕"))) : h("span", { class: "muted small" }, "No classes")));
  });
  const t = todayStr();
  const upcomingDated = (data.schedule || [])
    .filter(c => c.date >= t)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : toMin(a.start) - toMin(b.start)));
  const shownDated = upcomingDated.slice(0, 60);
  const dated = h("section", { class: "card" },
    h("h2", {}, "Classes from your school calendar"),
    h("p", { class: "sub" },
      upcomingDated.length
        ? upcomingDated.length + " sessions coming up — showing the next " + shownDated.length + ". These also block revision slots."
        : "No imported classes. Send me your calendar link or file and I will load it."),
    shownDated.length ? shownDated.map(c => h("div", { class: "row" },
      h("span", { class: "time" }, shortDate(c.date) + " · " + c.start + "–" + c.end),
      h("span", { class: "dot", style: "background:" + subjectColor(c.subject) }),
      h("span", { class: "grow" }, c.label || c.subject),
      c.room ? h("span", { class: "chip muted" }, c.room) : null,
      h("button", { class: "btn tiny danger", onclick: () => {
        if (confirm("Delete this session?")) {
          data.schedule = data.schedule.filter(x => x.id !== c.id);
          save();
          render();
        }
      } }, "✕"))) : null);
  root.append(list);
  root.append(dated);
}

function selectControl(options, value, allLabel, onchange) {
  const s = h("select", { onchange: e => onchange(e.target.value) });
  s.append(h("option", { value: "" }, allLabel));
  options.forEach(o => s.append(h("option", { value: o }, o)));
  s.value = options.includes(value) ? value : "";
  return s;
}

function submitExercise(e) {
  e.preventDefault();
  const g = id => document.getElementById(id).value.trim();
  const statement = g("e-statement");
  if (!statement) { alert("The statement is required."); return; }
  data.exercises.push({
    id: uid(),
    subject: g("e-subject") || "Maths",
    topic: g("e-topic") || "General",
    statement,
    answer: g("e-answer"),
    difficulty: Number(document.getElementById("e-difficulty").value) || 2,
    done: false
  });
  save();
  render();
}

function renderExercises(root) {
  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Exercise bank"),
      h("p", { class: "sub" }, "Tick exercises when solved — revision plans pick the ones not done yet."))));

  const subjects = allSubjects();
  const topics = [...new Set(data.exercises.map(x => x.topic))].sort();
  const filt = ui.filters;
  const shown = data.exercises.filter(x =>
    (!filt.subject || x.subject === filt.subject) &&
    (!filt.topic || x.topic === filt.topic) &&
    (!filt.hideDone || !x.done));

  root.append(h("section", { class: "card" },
    h("h2", {}, "Filters"),
    h("div", { class: "form-row" },
      selectControl(subjects, filt.subject, "All subjects", v => { filt.subject = v; render(); }),
      selectControl(topics, filt.topic, "All topics", v => { filt.topic = v; render(); }),
      h("label", { class: "checkline" },
        h("input", { type: "checkbox", checked: filt.hideDone, onchange: ev => { filt.hideDone = ev.target.checked; render(); } }),
        "Hide done")),
    h("p", { class: "muted small" }, shown.length + " exercise(s) shown")));

  root.append(h("form", { class: "card form-grid", onsubmit: submitExercise },
    h("h2", {}, "Add exercise"),
    h("div", { class: "form-grid-3" },
      h("label", {}, "Subject", h("input", { id: "e-subject", list: "subjects-e", placeholder: "Maths" })),
      h("label", {}, "Topic", h("input", { id: "e-topic", placeholder: "Substitution" })),
      h("label", {}, "Difficulty", (() => {
        const s = h("select", { id: "e-difficulty" });
        [1, 2, 3].forEach(d => s.append(h("option", { value: d }, "★".repeat(d))));
        s.value = "2";
        return s;
      })())),
    h("label", {}, "Statement", h("textarea", { id: "e-statement", rows: "2", placeholder: "∫ 2x(x² + 1)⁴ dx" })),
    h("label", {}, "Answer (optional)", h("input", { id: "e-answer" })),
    h("div", { class: "btns" }, h("button", { class: "btn", type: "submit" }, "Add exercise")),
    h("datalist", { id: "subjects-e" }, subjects.map(s => h("option", { value: s })))));

  root.append(h("section", { class: "card" },
    h("h2", {}, "Exercises"),
    shown.length ? shown.map(ex => exerciseRow(ex, h("button", {
      class: "btn tiny danger",
      onclick: () => {
        if (confirm("Delete this exercise?")) {
          data.exercises = data.exercises.filter(x => x.id !== ex.id);
          save();
          render();
        }
      }
    }, "✕"))) : h("p", { class: "empty" }, "No exercises match.")));
}

function regeneratePlan(p) {
  const pool = exercisePool(p.subject);
  if (!pool.length) { alert("No exercises left in the bank for " + p.subject + "."); return; }
  const np = generatePlan({
    subject: p.subject,
    goal: p.goal,
    testDate: p.testDate,
    perSession: p.perSession,
    dayOverrides: p.dayOverrides || null,
    dateOverrides: p.dateOverrides || null,
    topics: p.topics || null,
    startDate: p.startDate < todayStr() ? todayStr() : p.startDate
  });
  p.assignments = np.assignments;
  p.planned = np.planned;
  p.total = np.total;
  save();
  render();
}

function planCard(p) {
  const prog = planProgress(p);
  const pct = prog.total ? Math.round(100 * prog.done / prog.total) : 0;
  const open = ui.openPlan === p.id;
  const warn = p.planned < p.total
    ? h("p", { class: "warn" },
        "Only " + p.planned + " of " + p.total + " exercises fit before " + shortDate(p.testDate) +
        ". Increase exercises per session, extend your study hours in Settings, or tick exercises off and regenerate.")
    : null;
  const left = daysUntil(p.testDate);
  return h("section", { class: "card" },
    h("div", { class: "plan-head" },
      h("div", { class: "grow" },
        h("h2", {}, p.goal),
        h("div", { class: "ex-meta" },
          h("span", { class: "chip" }, p.subject),
          h("span", { class: "chip muted" }, "until " + shortDate(p.testDate)),
          p.dayOverrides ? h("span", { class: "chip muted" },
            p.perSession + "/day · Fri/WE " + (p.dayOverrides["5"] != null ? p.dayOverrides["5"] : p.perSession)) : null,
          h("span", { class: "muted small" }, left >= 0 ? left + " days left" : "past"),
          h("span", { class: "muted small" }, prog.done + "/" + prog.total + " done"))),
      h("div", { class: "btns" },
        h("button", { class: "btn tiny ghost", onclick: () => { ui.openPlan = open ? null : p.id; render(); } }, open ? "Hide" : "Open"),
        h("button", { class: "btn tiny ghost", onclick: () => regeneratePlan(p) }, "Regenerate"),
        h("button", { class: "btn tiny ghost", onclick: () => { p.active = !p.active; save(); render(); } }, p.active ? "Pause" : "Resume"),
        h("button", { class: "btn tiny danger", onclick: () => {
          if (confirm("Delete this plan?")) {
            data.plans = data.plans.filter(x => x.id !== p.id);
            save();
            render();
          }
        } }, "✕"))),
    h("div", { class: "bar" }, h("div", { class: "bar-fill", style: "width:" + pct + "%" })),
    open ? h("div", { class: "plan-body" },
      p.assignments.length ? p.assignments.map(a => sessionBlock(p, a)) : h("p", { class: "empty" }, "No sessions — check your study hours and timetable."),
      warn) : null);
}

function submitPlan(e) {
  e.preventDefault();
  const g = id => document.getElementById(id).value.trim();
  const subject = g("p-subject") || "Maths";
  const goal = g("p-goal") || subject + " revision";
  const testDate = g("p-date");
  const start = g("p-start") || todayStr();
  const per = Math.max(1, Number(g("p-per")) || 5);
  if (!testDate) { alert("Pick a test / target date."); return; }
  if (testDate < start) { alert("The test date must be after the start date."); return; }
  const perWe = Number(g("p-per-we")) || 0;
  const dayOverrides = perWe > 0 ? { "5": perWe, "6": perWe, "0": perWe } : null;
  data.plans.push(generatePlan({ subject, goal, testDate, perSession: per, dayOverrides, topics: null, startDate: start }));
  save();
  render();
}

function renderRevision(root) {
  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Revision plans"),
      h("p", { class: "sub" }, "Exercises are spread over your free slots between today and the test date."))));

  root.append(h("form", { class: "card form-grid", onsubmit: submitPlan },
    h("h2", {}, "New revision plan"),
    h("div", { class: "form-grid-4" },
      h("label", {}, "Subject", h("input", { id: "p-subject", list: "subjects-p", placeholder: "Maths" })),
      h("label", {}, "Goal (e.g. Integrals test)", h("input", { id: "p-goal", placeholder: "Integrals test" })),
      h("label", {}, "Test / target date", h("input", { id: "p-date", type: "date" })),
      h("label", {}, "Exercises per session", h("input", { id: "p-per", type: "number", min: "1", value: "5" })),
      h("label", {}, "Friday + weekend per session (optional)", h("input", { id: "p-per-we", type: "number", min: "1", placeholder: "same" }))),
    h("label", {}, "Start date", h("input", { id: "p-start", type: "date", value: todayStr() })),
    h("div", { class: "btns" }, h("button", { class: "btn", type: "submit" }, "Generate plan")),
    h("datalist", { id: "subjects-p" }, allSubjects().map(s => h("option", { value: s })))));

  if (!data.plans.length) {
    root.append(h("p", { class: "empty" }, "No plans yet. Create one above."));
    return;
  }
  data.plans.slice().sort((a, b) => b.createdAt - a.createdAt).forEach(p => root.append(planCard(p)));
}

function submitEvent(e) {
  e.preventDefault();
  const g = id => document.getElementById(id).value.trim();
  const title = g("v-title");
  const date = g("v-date");
  if (!title || !date) { alert("Title and date are required."); return; }
  data.events.push({ id: uid(), title, type: g("v-type") || "test", date, subject: g("v-subject") });
  save();
  render();
}

function eventRowWithDelete(ev, past) {
  return h("div", { class: "row" + (past ? " past" : "") },
    h("span", { class: "time" }, shortDate(ev.date)),
    h("span", { class: "chip " + ev.type }, ev.type),
    h("span", { class: "grow" }, ev.title),
    ev.subject ? h("span", { class: "chip" }, ev.subject) : null,
    !past ? h("span", { class: "muted" }, daysUntil(ev.date) === 0 ? "today" : "in " + daysUntil(ev.date) + "d") : null,
    h("button", { class: "btn tiny danger", onclick: () => {
      if (confirm("Delete?")) {
        data.events = data.events.filter(x => x.id !== ev.id);
        save();
        render();
      }
    } }, "✕"));
}

function renderEvents(root) {
  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Tests & deadlines"), h("p", { class: "sub" }, "Everything with a date."))));

  root.append(h("form", { class: "card form-grid", onsubmit: submitEvent },
    h("h2", {}, "Add"),
    h("div", { class: "form-grid-4" },
      h("label", {}, "Title", h("input", { id: "v-title", placeholder: "Integrals test" })),
      h("label", {}, "Type", (() => {
        const s = h("select", { id: "v-type" });
        [["test", "Test"], ["deadline", "Deadline"], ["homework", "Homework"]].forEach(([v, l]) => s.append(h("option", { value: v }, l)));
        return s;
      })()),
      h("label", {}, "Date", h("input", { id: "v-date", type: "date" })),
      h("label", {}, "Subject (optional)", h("input", { id: "v-subject", list: "subjects-v", placeholder: "Maths" }))),
    h("div", { class: "btns" }, h("button", { class: "btn", type: "submit" }, "Add")),
    h("datalist", { id: "subjects-v" }, allSubjects().map(s => h("option", { value: s })))));

  const t = todayStr();
  const upcoming = data.events.filter(e => e.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1));
  const past = data.events.filter(e => e.date < t).sort((a, b) => (a.date < b.date ? 1 : -1));
  root.append(h("section", { class: "card" }, h("h2", {}, "Upcoming"),
    upcoming.length ? upcoming.map(ev => eventRowWithDelete(ev)) : h("p", { class: "empty" }, "Nothing upcoming.")));
  if (past.length) {
    root.append(h("section", { class: "card" }, h("h2", {}, "Past"), past.map(ev => eventRowWithDelete(ev, true))));
  }
}

function saveSettings(e) {
  e.preventDefault();
  const g = id => document.getElementById(id).value;
  data.settings = { weekdayStart: g("s-ws"), weekdayEnd: g("s-we"), weekendStart: g("s-xs"), weekendEnd: g("s-xe") };
  save();
  render();
}

function exportData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: "myplanner-backup-" + todayStr() + ".json" });
  a.click();
  URL.revokeObjectURL(a.href);
}

function importData(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed || !Array.isArray(parsed.exercises)) throw new Error("bad file");
      data = parsed;
      save();
      render();
    } catch (err) {
      alert("That file is not a valid MyPlanner backup.");
    }
  };
  reader.readAsText(file);
}

function resetAll() {
  if (!confirm("Delete ALL data and start fresh? This cannot be undone.")) return;
  localStorage.removeItem(STORE_KEY);
  load();
  render();
}

function renderSettings(root) {
  root.append(h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, "Settings"),
      h("p", { class: "sub" }, "Study hours define your free slots for revision plans."))));

  const s = data.settings;
  root.append(h("form", { class: "card form-grid", onsubmit: saveSettings },
    h("h2", {}, "Study hours"),
    h("div", { class: "form-grid-4" },
      h("label", {}, "Weekdays from", h("input", { id: "s-ws", type: "time", value: s.weekdayStart })),
      h("label", {}, "Weekdays until", h("input", { id: "s-we", type: "time", value: s.weekdayEnd })),
      h("label", {}, "Weekend from", h("input", { id: "s-xs", type: "time", value: s.weekendStart })),
      h("label", {}, "Weekend until", h("input", { id: "s-xe", type: "time", value: s.weekendEnd }))),
    h("div", { class: "btns" }, h("button", { class: "btn", type: "submit" }, "Save"))));

  root.append(h("section", { class: "card" }, h("h2", {}, "Your data"),
    h("p", { class: "sub" }, "Everything is stored on this computer. Export a backup before big changes."),
    h("div", { class: "btns" },
      h("button", { class: "btn ghost", type: "button", onclick: exportData }, "Export backup"),
      h("label", { class: "btn ghost file" }, "Import backup",
        h("input", { type: "file", accept: ".json", style: "display:none", onchange: importData })),
      h("button", { class: "btn danger", type: "button", onclick: resetAll }, "Reset everything"))));
}

const VIEWS = {
  today: renderToday,
  week: renderWeek,
  timetable: renderTimetable,
  exercises: renderExercises,
  revision: renderRevision,
  events: renderEvents,
  settings: renderSettings
};

function render() {
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === ui.view));
  const root = document.getElementById("view");
  root.innerHTML = "";
  VIEWS[ui.view](root);
}

load();
ui.weekStart = mondayOf(todayStr());
document.querySelectorAll(".nav-btn").forEach(b =>
  b.addEventListener("click", () => { ui.view = b.dataset.view; render(); }));
render();
