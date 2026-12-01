# MyPlanner

A personal day planner + revision scheduler. Runs as a **website** — open it in any browser, on computer or phone.

## Use it

Open: **https://dobermannlovers.github.io/myplanner/**

Bookmark it or add it to your phone's home screen. Your data is saved in the browser automatically — nothing to install.

**Getting updates:** when the planner is updated, just refresh the page (or close and reopen the tab). Your saved data is kept.

**Moving devices/browsers:** use *Settings → Export backup* on the old one, then *Import backup* on the new one.

## What it does

- **Today** — your classes (from your Efrei calendar, with rooms), upcoming tests/deadlines, and today's revision exercises with checkboxes.
- **Week** — full week view with classes, revision sessions, and events.
- **Timetable** — your real dated schedule from your Efrei calendar (including DE/CE exams), plus any weekly classes you add yourself. Revision free slots are computed from all of these.
- **Exercises** — your exercise bank. Ships with 39 integral exercises by topic. Tick them off when solved, or add your own.
- **Revision plan** — pick a subject, a test date, and exercises per session. One session per day in your longest free slot, finishing before the exam.
- **Tests & deadlines** — every DE/CE exam detected in your calendar, plus anything you add.
- **Settings** — study hours (weekday and weekend windows), backup export/import.

## Notes

- Data lives in the browser's local storage on the device you use — export a backup regularly if it matters.
- This repo is public: it contains your school calendar and the exercise bank, but **never** your personal progress data.

## Files

- `index.html`, `style.css`, `app.js` — the app
- `data/default-data.js` — starter data (calendar, exams, exercise bank); new content is merged into your local data automatically on update
- `Start MyPlanner.bat` — optional Windows launcher for offline use (unzip the repo and double-click it)
