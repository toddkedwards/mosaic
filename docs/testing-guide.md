# Mosaic — Testing Guide (Door 1 + Door 2)

Goal: confirm both creation paths work, and keep a running BUG LIST as you go
(that list is the real deliverable — hand it back and I fix). This is the
Phase-1 dogfood/validation step.

> Note: AI features run **offline** with a built-in demo (no API key needed) —
> good enough to test the whole *flow*. Full Claude generation needs a key field
> we haven't added yet (quick to add when you want it). Test with the demo for now.

---

## 0. Start clean (do this first, every time)
1. If Mosaic is already open, press **⌘Q** to fully quit (the red ✕ is not enough).
2. Open **Mosaic** from Applications.
3. ✅ You should see the splash card with **no empty black bar** at the top.

---

## TEST A — Door 2: "Describe a course" (the new AI generator)

**A1. From the splash:**
1. Click **"Describe a course"** (the ✨ wand option, under "Open a course…").
2. A box appears. Type a description, e.g.:
   - *"Teach new managers how to give constructive feedback, with a practice conversation."*
3. Click **Generate course**. Wait a moment.
4. ✅ PASS = a full course appears on the canvas, and the **left Slides panel shows several slides** (roughly: Title, 2–3 content slides, 1–2 Quiz slides, a Practice slide).

**A2. Check what it built:**
5. Click each slide in the left panel — ✅ each should have real content (heading + text/bullets).
6. Open the **Quiz** slide(s) — ✅ a question with answer choices.
7. Open the **Practice** slide — ✅ a chat scenario element ("Now you try").

**A3. The toolbar entry (generate from inside the editor):**
8. With a course open, click the **wand button** in the top toolbar (near the star).
9. ✅ The same "Describe a course" box appears and generates.

**Note for A:** offline, titles come from your wording (e.g. "Give constructive
feedback"). It's templated in demo mode — that's expected; real Claude is richer.
*Bug-watch:* nothing generates, an error message, missing slides, or it dumps you somewhere weird.

---

## TEST B — Door 1: build by hand + Practice + export (the core)

**B1. New course:**
1. Splash → **New course** (blank canvas).

**B2. Add content:**
2. Toolbar **A** (Text) → a text box appears → **double-click it** → type a heading.
3. Add a **Shape**, an **Image** (it'll ask for a file), a **Button** — one each, just to confirm they drop in and you can move/resize them.

**B3. Add a Practice scenario (the differentiator):**
4. Click the **chat-bubble** toolbar button (Practice). A chat card appears.
5. With it selected, the right **Properties** panel shows fields — set a **Persona**, **Scenario**, **Objective**, **Rubric**, **Opening line** (or leave the defaults).
6. Click **Preview** (top right).
7. In the chat, **type a reply** and press Enter → ✅ the AI character responds.
8. Click **"I'm done — score me"** → ✅ a green "Passed" or red "Not yet" verdict appears.

**B4. Variables + a trigger (interactivity):**
9. Exit Preview. Click **Variables** (toolbar) → add a boolean variable named `passed`.
10. Select the Practice element → Properties → set **"Set variable on result" = passed**.
11. Add a Text box that says `Result: {passed}`.
12. Preview again, complete the practice → ✅ the `{passed}` text updates to true/false.

**B5. Export:**
13. **Share** (top right) → choose **SCORM** (or **Web**).
14. ✅ A file/zip is produced (saved where you pick).

*Bug-watch:* elements that won't drop/move, Preview not running the chat, score not showing, variables not updating, export failing.

---

## TEST C — Lifecycle (the things we just fixed)
1. **Open a course** (`spot-the-phish.mosaic` in `~/Documents/Mosaic/demos/`) → ✅ it loads.
2. **Close Course** (⌘W) → ✅ back to the clean splash (app stays open).
3. **File → New** (menu bar, immediately, no Dock click) → ✅ a new blank course opens.
4. Splash → **Open a course…** → if you **Cancel** the file dialog → ✅ you stay on the splash (not a random blank editor).

---

## How to log bugs (so I can fix fast)
For each issue: **what you did → what you expected → what actually happened** (one line each). Screenshots help. Hand me the list and I'll work through it.

## When tests pass
You'll have proven the core loop end-to-end (generate OR build → practice → export).
That's the green light to: (a) wire a live API-key field for full Claude generation,
and (b) build one real course start-to-finish as the validation milestone.
