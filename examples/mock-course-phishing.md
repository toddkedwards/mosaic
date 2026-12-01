# Mock course (dogfood build): "Phishing Awareness — Spot the Scam"

A ~20-slide course to BUILD in Mosaic end-to-end. Topic chosen because it's a
real compliance staple and naturally uses every feature. Build it, export to
SCORM Cloud, and keep a friction log.

**Course settings:** Title "Phishing Awareness — Spot the Scam" · Language English ·
Passing score 80% · Require answering questions before advancing = ON.

**Learning objectives (put on slide 3):**
1. Define phishing and distinguish its common forms — email, smishing (SMS), vishing (voice).
2. Identify the red flags of a phishing message (spoofed sender, urgency, generic greeting, suspicious link, credential requests).
3. Choose the correct response — don't click, verify independently, report to IT.
4. Apply a Stop → Think → Report habit to everyday messages.
5. Recognize that a well-crafted phishing email can look legitimate, so vigilance always matters.

**Course art:** generated placeholder PNGs live in `~/Desktop/Phishing Course Assets/`
(also backed up in `docs/course-assets/phishing/`). See that folder's READ-ME for
the image → slide map.

---

## Slide-by-slide

1. **Title** — Heading "Phishing Awareness", subtitle "Spot the Scam", a Button
   "Start" (action: Go to next slide). Slide setting: **Lock the Next button**
   (force the Start button).
2. **Why it matters** — Heading + body text + an Image (a lock/email graphic) +
   a colored Shape behind the text for emphasis.
3. **Learning objectives** — Heading + the 3 objectives (separate text lines /
   text elements; try bold + color). *(Tests text styling; flag if you wish lists existed.)*
4. **What is phishing?** — Heading + body + a Shape (rounded rectangle) callout.
5. **Three forms (TABS interaction)** — 3 buttons (Email / Smishing / Vishing) +
   3 text panels (panels 2–3 **Start hidden**). Each tab: triggers → Show its
   panel, Hide the other two, Set state of itself = Selected, others = Normal.
   Give the tabs a **Hover** + **Selected** state color.
6. **Anatomy of a phishing email (CLICK-TO-REVEAL)** — an Image of an email +
   3 "red flag" callout texts that **Start hidden**; 3 small Shapes (hotspots)
   over the image, each: trigger → Toggle its callout. *(Tests hotspots + reveal.)*
7. **Knowledge check — True/False** — "All phishing emails have obvious spelling
   mistakes." → **False**. 100 pts.
8. **Red flags recap (ACCORDION)** — 3 clickable text rows, each Toggles a hidden
   detail line. *(Another reveal pattern.)*
9. **Knowledge check — Multiple response** — "Select all phishing red flags:"
   Urgent threats ✓ / Generic greeting ✓ / Mismatched link ✓ / Your manager's real
   name ✗. 100 pts.
10. **Scenario setup** — "You get this email from 'IT Support'…" Image + 2 Buttons:
    "Click the link" (action: Go to slide 11) and "Report it" (action: Go to
    slide 12). *(Tests branching via button navigation.)*
11. **Scenario — wrong path** — "Not the best move." text + Button "Try again"
    (Go to slide 10).
12. **Scenario — right path** — "Nice — reporting is correct." + Button "Continue"
    (Go to next slide).
13. **Knowledge check — Single choice** — "Best first action for a suspicious
    email?" Reply and ask / **Report to IT** ✓ / Delete and ignore. 100 pts.
14. **Matching** — match the term to its definition: Phishing↔email scam,
    Smishing↔text scam, Vishing↔voice scam, Spear-phishing↔targeted scam. 100 pts.
15. **Fill in the blank** — "If you're unsure, always ______ the sender before
    acting." Accepted: verify, confirm, check. 100 pts.
16. **Key takeaways** — Heading + 3–4 summary points + Shapes; maybe an Audio
    narration clip (drag an mp3 onto the timeline) to test sync.
17. **Before the quiz** — text "Answer each question to continue." (Require-answers
    is ON course-wide — Next should lock until answered on question slides.)
18. **Quiz Q1 — Single choice** (any phishing fact). 100 pts.
19. **Quiz Q2 — Multiple response** (red flags again, fresh). 100 pts.
20. **Complete** — "You're done!" + Button "Submit / score quiz" (action: Submit).
    Passing 80%.

*(8 scored questions × 100 = 800; pass = 640 / 80%.)*

---

## Features this build exercises (tick as you go)
- [ ] Text styling (heading roles, bold, color, align) · Shapes · Images · Buttons
- [ ] Tabs interaction (show/hide + Selected state) · Hover state
- [ ] Click-to-reveal hotspots + Start-hidden + Toggle
- [ ] Branching scenario (button Go-to-slide)
- [ ] All 5 question types (single, multiple, true/false, fill, matching)
- [ ] Gated nav (Lock Next on title; Require-answers on quiz)
- [ ] Timeline: an audio narration slide + sync
- [ ] Slide rail: rename slides, reorder
- [ ] Accessibility: run the full check, fix flagged items (alt text, contrast, headings)
- [ ] Language setting
- [ ] Export: SCORM 1.2 + 2004 → SCORM Cloud; xAPI → LRS; Web → local host

## Friction log (fill this while building)
> Slide # / step — what felt slow, awkward, confusing, or missing.
