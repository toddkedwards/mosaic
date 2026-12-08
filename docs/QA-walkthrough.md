# Mosaic — QA walkthrough (how to test)

A step-by-step process for a thorough QA pass. Goal: find what's broken before we
polish. Don't fix anything as you go — just **record findings** and keep moving.

## 0. Setup (5 min)
1. Open the **Mosaic** app.
2. Confirm the 4 test packages are on your **Desktop**:
   `mosaic-scorm-test-scorm12.zip`, `-scorm2004.zip`, `-xapi.zip`, `-web.zip`.
3. Open a free **SCORM Cloud** account at https://cloud.scorm.com (you've used it
   before). This is where SCORM/xAPI packages get tested.
4. Open a blank note (Notes/TextEdit) to log findings. Use this format per issue:

   ```
   #<n> [Area] — Pass / Fail
   Steps: what I clicked/did
   Expected: what should happen
   Actual: what happened (attach a screenshot: Cmd+Shift+4)
   ```

**Mindset:** try to break it. Click the "wrong" things, leave fields blank, answer
questions wrong on purpose, resize the window. Edge cases are where bugs hide.

---

## Phase 1 — Authoring (build a small course from scratch) (~15 min)
This both tests the editor AND gives you a course to export later.

1. **New course** (Share ▾ region → ⋯ → New course, or just use the open one).
   Name it (top-center title) "QA Test".
2. **Slide 1 (title):** add **Text** → double-click → type a title. Change its
   style/size/color/bold/align in the inspector Style tab.
   - ✅ Good: text updates live; blue selection box + handles appear on click.
   - 🚩 Flag if: can't select, no handles, changes don't apply.
3. Add a **Button** → set label (double-click), pick a style (Filled/Outline/Text),
   set "When clicked → Go to next slide".
4. **Slide 2:** + Slide. Add a **Shape** (try Rectangle, Ellipse, Line), an
   **Image** (pick a file; set alt text), and another **Text**.
   - Test inspector tabs: **Style / Arrange / Timing** all show sensible controls.
5. **Add a question:** + Question. In the inspector, change **Question type** and
   build one of EACH: Multiple choice, Multiple response, True/False, Fill-in-the-
   blank, Matching. Mark the correct answer(s); set points.
   - 🚩 Flag if: a type renders wrong, can't mark correct, choices won't edit.
6. **Save:** Share ▾ → Save .mosaic file (you'll re-open it in Phase 7).

---

## Phase 2 — Timeline (~10 min)
1. Click **Timeline** (bottom) to expand it.
2. **Select** a bar (click it) → it highlights; **drag** it to move; drag its
   **edges** to trim. Watch for the **snap guide** when an edge lines up with
   another bar or the red playhead.
3. **Skim:** hover across the lanes → a ghost line + time chip follows, and the
   slide preview updates to that moment (timed elements appear/disappear).
4. **Delete:** hover a lane → click the trash icon (or select + Delete key).
5. **Drag media in:** drag an image or audio file from Finder **onto the timeline**.
   - ✅ Good: it's added (image as a picture, audio as narration).
   - 🚩 Flag if: nothing happens on drop (note it — this one's unverified).
6. **Zoom** slider + **Fit** button behave.

---

## Phase 3 — Interactions in Preview (~10 min)
1. On a slide, select an element → inspector → **INTERACTIONS**:
   - Tick **Start hidden** on one element (call it the "answer").
   - On a **second** element (a shape/text/button), add **+ Interaction** →
     "When clicked → **Show** → [the hidden element]".
   - Optionally enable a **Hover** state (give it a *different* color so you can
     see it) and a **Set state → Disabled** interaction.
2. Click **▶ Preview** (top-right).
   - ✅ Good: hidden element is gone; clicking the hotspot reveals it; hover
     changes the color; the badge "Preview — click Edit…" shows.
   - 🚩 Flag if: clicking does nothing, or the hidden element shows anyway.
3. Click **Edit** to return.

---

## Phase 4 — Accessibility & Localization (~5 min)
1. **A11y check** (toolbar accessibility icon) → panel lists issues. Click an issue
   → it should jump to that element. Fix-prompts make sense?
2. **Tab key**: in Preview, press Tab repeatedly — focus should move through
   buttons, choices, hotspots with a visible ring.
3. **Language/RTL:** deselect everything → COURSE → **Language** → pick **Arabic**.
   - ✅ Good: the canvas flips right-to-left. Set back to English → flips back.

---

## Phase 5 — Export to SCORM Cloud (the big one) (~20 min)
Do this for **SCORM 1.2** first, then repeat for **SCORM 2004**.

1. In Mosaic: Share ▾ → **Export SCORM 1.2** → save the .zip (Desktop is fine).
   (Or just use the ready-made `mosaic-scorm-test-scorm12.zip`.)
2. In SCORM Cloud: **Library → Import Course → Upload** the .zip → Import.
3. Click **Launch** (or "Preview"/"Launch in new tab") to play it.
4. Go through the whole course:
   - Navigation: Start button, Next/Back/Finish, the "Jump to results" button,
     "Open a link" opens a new tab.
   - Answer each question — try some **right** and some **wrong**; confirm the
     correct/incorrect feedback. For multiple/fill/matching use **Check answer**.
   - Matching dropdowns should be **shuffled** (not in the left-column order).
   - Interaction slide: tap the blue box (reveals callout / darkens on hover),
     the "disable the box" line greys it out.
   - Gated nav: Title's bottom **Next is disabled** (use Start); on question
     slides **Next is disabled until answered**.
5. **Finish** the course, then in SCORM Cloud open the **Registration** for your
   run (Library → the course → Registrations, or the launch report).
   - ✅ Good: it reports a **score** and **Passed/Failed** (≥70% passes). Do one
     all-correct run (100% Passed) and one mostly-wrong (Failed).
   - 🚩 Flag if: no score recorded, wrong pass/fail, a question type doesn't grade.
6. **Repeat steps 1–5 with the SCORM 2004 package.** Same checks; in SCORM Cloud
   the course should register as a 2004 package.

---

## Phase 6 — xAPI + Web (~10 min)
1. **xAPI:** import `mosaic-scorm-test-xapi.zip` to SCORM Cloud the same way
   (SCORM Cloud has a built-in LRS). Launch + finish, then check the registration
   /xAPI data shows statements (initialized, one "answered" per question, passed/failed, completed).
2. **Web (no LMS):** unzip `mosaic-scorm-test-web.zip`. Easiest way to view it:
   open Terminal in that folder and run `python3 -m http.server`, then visit
   http://localhost:8000 in a browser. (Opening index.html directly via file://
   may be blocked by the browser — that's expected.)
   - ✅ Good: the course runs, questions work locally. There's no LMS, so no score
     is reported anywhere — that's expected for Web output.

---

## Phase 7 — Import (~2 min)
1. Mosaic: **File → Open…** → choose the **.mosaic** file you saved in Phase 1.
   - ✅ Good: your course loads back into the editor, intact and editable.

---

## When you're done
Send me your findings list. Group by Pass/Fail; screenshots help a lot. Expect a
batch of bugs — that's the whole point. We'll triage, fix, and re-test.
