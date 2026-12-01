# SCORM Cloud test checklist

The exported player is verified locally over plain HTTP (all slides render,
quiz grades, Practice mock chats, zero console errors — 2026-07-04). What
CANNOT be verified without a real LMS is the SCORM API handshake and score
reporting. This is the 30-minute cloud session that proves it.

## Setup (once)
1. Free account: https://cloud.scorm.com (SCORM Cloud by Rustici — the
   industry reference implementation; if it passes here, most LMSs follow).
2. In Mosaic, open a course with at least: 1 content slide, 1 quiz question,
   1 Practice slide (`demos/phishing-awareness-claude.mosaic` is ideal).
3. Share → **Export SCORM 1.2** → save the zip.

## Test A — SCORM 1.2 (the compatibility king)
- [ ] Library → Import Course → the zip imports with **no manifest errors**.
- [ ] Launch it. First slide renders (no blank frame, no console errors —
      open the browser dev console during playback).
- [ ] Navigate all slides; layouts and images intact.
- [ ] Answer the quiz question(s), correct on some, wrong on others.
- [ ] Practice slide: chat works (offline mock is EXPECTED — no key in the
      package), "I'm done — score me" produces a verdict.
- [ ] Finish the course. Back in SCORM Cloud → Registration details:
      - [ ] **Completion status** recorded (completed/passed)
      - [ ] **Score** matches the quiz result and the course passing score
- [ ] Relaunch the same registration: does it resume sanely (no crash;
      restarting from slide 1 is acceptable v1 behavior — note what happens).

## Test B — SCORM 2004 4th Ed
- [ ] Repeat import + launch + finish. Watch specifically for manifest
      validation complaints (2004 schemas are pickier).

## Test C — xAPI (Tin Can)
- [ ] Import the xAPI export; launch; finish.
- [ ] LRS viewer: statements recorded (launched/answered/completed).

## Test D — the AI hook (optional, 5 min)
1. Unzip the package, open `config.js`, set:
   `window.MosaicConfig = { anthropicKey: "sk-ant-…" };` (test key only —
   anyone who can download the package can read it).
2. Re-zip, re-import, launch → the Practice persona should be live Claude.
3. Delete the test key from the Anthropic Console afterward.

## What to log for the fix list
For each failure: which test, what you clicked, what you expected, what
happened, plus a screenshot of any SCORM Cloud error detail. The usual
suspects on first LMS contact: manifest schema nits, popup/iframe sizing,
score not committing on window close (unload timing).
