# MyPlanner

A personal day planner + revision scheduler that runs on your computer. No installation needed.

## Install on Windows

1. On GitHub, click the green **Code** button → **Download ZIP**.
2. Unzip it anywhere (e.g. `Documents\MyPlanner`).
3. Double-click **`Start MyPlanner.bat`**.

That opens MyPlanner in its own window (like a normal desktop app — no address bar, no tabs). To pin it to your taskbar: while it's open, right-click its taskbar icon → **Pin to taskbar**.

Requires Chrome or Edge (Edge is already on every Windows PC).

## What it does

- **Today** — your classes, upcoming tests/deadlines, and today's revision exercises with checkboxes.
- **Week** — full week view with classes, revision sessions, and events.
- **Timetable** — your real class schedule from your Efrei calendar (dated sessions with rooms), plus any weekly classes you add yourself. Free slots for revision are computed from all of these.
- **Exercises** — your exercise bank. Ships with 39 starter integral exercises (by topic: substitution, by parts, partial fractions, trig, definite integrals, mixed). Tick them off when solved, or add your own.
- **Revision plan** — pick a subject, a test date, and exercises per session. It spreads the exercises over your free slots between now and the test, and warns you if everything doesn't fit.
- **Tests & deadlines** — anything with a date.
- **Settings** — study hours (weekday and weekend windows), backup export/import.

## Your data

Everything is stored locally on your computer (browser storage). It survives app updates. Use **Settings → Export backup** regularly if the data matters to you.

## Updating

When you ask for changes (new exercises, new features, loading your timetable), the app is updated in this repo. To get the update: download the ZIP again and replace your folder. Your saved data is kept.

## Files

- `index.html`, `style.css`, `app.js` — the app
- `data/default-data.js` — starter data (exercise bank); new starter exercises are merged into your local data automatically on update
- `Start MyPlanner.bat` — Windows launcher
