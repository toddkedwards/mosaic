/*
 * Mosaic — accessibility utilities
 *
 * Accessibility is a Mosaic moat, not an afterthought (WCAG/508 is the named
 * gap in AI-generated e-learning). These helpers power the live audit in the
 * editor and the same standards the published output is held to:
 *   - WCAG contrast ratios
 *   - a course audit: missing alt text, low contrast, missing headings/titles
 *
 * Reading order = element array order (= DOM order = screen-reader order), so
 * the order you stack elements is the order they're announced.
 */
(function (global) {
  "use strict";

  function hexToRgb(hex) {
    if (!hex) return null;
    var h = String(hex).trim().replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  function channel(c) {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function luminance(rgb) {
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  }

  /** WCAG contrast ratio between two hex colors (1–21), or null if unparseable. */
  function contrastRatio(fg, bg) {
    var a = hexToRgb(fg), b = hexToRgb(bg);
    if (!a || !b) return null;
    var l1 = luminance(a), l2 = luminance(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** Large text per WCAG: >=24px, or >=18.66px bold (weight >=700). */
  function isLargeText(el) {
    var size = el.fontSize || 0;
    var bold = parseInt(el.weight, 10) >= 700;
    return size >= 24 || (size >= 18.66 && bold);
  }

  /** Minimum AA ratio for an element's text. */
  function aaThreshold(el) { return isLargeText(el) ? 3.0 : 4.5; }

  // Objectives should name something a learner does that you can see or measure.
  // These verbs name a state of mind instead, so nothing can check them.
  var VAGUE_VERB = /^(understand|know|learn|be aware|become aware|be familiar|become familiar|appreciate|grasp|realize|believe|recognize the importance|gain an understanding|have an understanding|be able to understand)\b/i;
  var STEM = /^(by the end( of (this|the) (course|module|lesson|training))?,?\s*)?(you|learners?|students?|participants?)?\s*(will|should)?\s*(be able to\s*)?/i;
  // Answer choices that let a learner pass without knowing the content.
  var GIVEAWAY_CHOICE = /^(all|none|both|neither) of the (above|these|options)\.?$/i;

  // Button labels that don't say what happens (WCAG 2.4.6 / 2.4.9).
  var VAGUE_LABEL = /^(click|click here|here|button|link|more|read more|learn more|go|ok|this|tap here|press here)[.!]?$/i;

  /**
   * Audit a whole course. Returns [{ slideIndex, slideName, elId, severity, message }].
   * severity: "error" (fails a real WCAG/standards need) | "warn" (likely problem).
   */
  function auditCourse(course) {
    var issues = [];
    function add(slideIndex, slideName, elId, severity, message) {
      issues.push({ slideIndex: slideIndex, slideName: slideName, elId: elId, severity: severity, message: message });
    }

    var objectives = Array.isArray(course.objectives) ? course.objectives : [];
    var objById = {}, tested = {};
    objectives.forEach(function (o) { objById[o.id] = o; });

    if (!course.lang || !String(course.lang).trim()) {
      add(-1, null, null, "error", "Course is missing a language (needed for screen readers).");
    }

    course.slides.forEach(function (slide, i) {
      var name = slide.name || ("Slide " + (i + 1));
      if (!slide.name || !slide.name.trim()) {
        add(i, name, null, "warn", "Slide has no title (used as its accessible name).");
      }
      var texts = slide.elements.filter(function (e) { return e.type === "text"; });
      var hasHeading = texts.some(function (e) { return /^heading/.test(e.role || ""); });
      if (texts.length && !hasHeading) {
        add(i, name, null, "warn", "Slide has text but no heading — screen-reader users can't scan it.");
      }

      slide.elements.forEach(function (el) {
        if (el.type === "text") {
          if (!el.text || !el.text.trim()) {
            add(i, name, el.id, "warn", "Empty text element.");
            return;
          }
          var ratio = contrastRatio(el.color, slide.background || "#ffffff");
          if (ratio != null && ratio < aaThreshold(el)) {
            add(i, name, el.id, "error",
              "Low contrast (" + ratio.toFixed(2) + ":1, needs " + aaThreshold(el) + ":1): “" +
              el.text.slice(0, 32) + "”");
          }
        } else if (el.type === "image") {
          if (!el.decorative && (!el.alt || !el.alt.trim())) {
            add(i, name, el.id, "error", "Image missing alt text (mark decorative if it conveys nothing).");
          }
        } else if (el.type === "question") {
          if (!el.prompt || !el.prompt.trim()) {
            add(i, name, el.id, "warn", "Question has no prompt.");
          }
          var qkind = el.kind || "single";
          if (qkind === "fill") {
            var answers = (el.answers || []).filter(function (a) { return a && a.trim(); });
            if (!answers.length) add(i, name, el.id, "error", "Fill-in-the-blank needs at least one accepted answer.");
          } else if (qkind === "matching") {
            var goodPairs = (el.pairs || []).filter(function (p) { return p && (p.left || "").trim() && (p.right || "").trim(); });
            if (goodPairs.length < 2) add(i, name, el.id, "error", "Matching needs at least two complete pairs.");
          } else {
            var filled = (el.choices || []).filter(function (c) { return c && c.trim(); });
            if (filled.length < 2) {
              add(i, name, el.id, "error", "Question needs at least two non-empty choices.");
            }
            if (qkind === "multiple") {
              if (!(el.answerIndices || []).length) add(i, name, el.id, "error", "Multiple-response question has no correct answers marked.");
            } else if (el.answerIndex == null || el.answerIndex < 0 || el.answerIndex >= (el.choices || []).length) {
              add(i, name, el.id, "error", "Question has no valid correct answer marked.");
            }
          }
          // Question quality: the rules the AI follows, applied to hand-written questions too.
          if (qkind === "single" || qkind === "multiple") {
            var ch = (el.choices || []).map(function (c) { return String(c || "").trim(); }).filter(Boolean);
            if (ch.some(function (c) { return GIVEAWAY_CHOICE.test(c); })) {
              add(i, name, el.id, "warn", "Avoid “all of the above” / “none of the above”. Learners can pick it by spotting two right answers, without knowing the rest.");
            }
            if (qkind === "single" && ch.length >= 3 && el.answerIndex != null && el.choices[el.answerIndex]) {
              var right = String(el.choices[el.answerIndex]).trim().length;
              var others = ch.filter(function (c, k) { return c !== String(el.choices[el.answerIndex]).trim(); }).map(function (c) { return c.length; });
              var longestOther = Math.max.apply(null, others);
              if (others.length && right > longestOther + 20 && right > longestOther * 1.5) {
                add(i, name, el.id, "warn", "The right answer is much longer than the others, so it stands out. Make the choices about the same length.");
              }
            }
          }
          if (!String(el.feedbackCorrect || "").trim() && !String(el.feedbackIncorrect || "").trim()) {
            add(i, name, el.id, "warn", "Question has no feedback. Learners only see “Correct” or “Not quite”. Say why, so a wrong answer still teaches.");
          } else if (!String(el.feedbackIncorrect || "").trim()) {
            add(i, name, el.id, "warn", "Question has no feedback for a wrong answer. That's when learners need it most.");
          }
          // Alignment: once a course has objectives, every question should say
          // which one it measures (Properties ▸ Tests objective).
          if (objectives.length) {
            if (!el.objectiveId) add(i, name, el.id, "warn", "Question isn't linked to an objective.");
            else if (!objById[el.objectiveId]) add(i, name, el.id, "warn", "Question is linked to an objective that was removed.");
            else tested[el.objectiveId] = true;
          }
        } else if (el.type === "roleplay") {
          if (!String(el.rubric || "").trim()) add(i, name, el.id, "error", "Practice has no grading rubric, so it can't be scored.");
          if (objectives.length) {
            if (!el.objectiveId) add(i, name, el.id, "warn", "Practice isn't linked to an objective. Link it in Properties ▸ Tests objective so it counts in reports.");
            else if (!objById[el.objectiveId]) add(i, name, el.id, "warn", "Practice is linked to an objective that was removed.");
            else tested[el.objectiveId] = true;
          }
        } else if (el.type === "audio") {
          if (el.src && !(el.transcript && String(el.transcript).trim())) {
            add(i, name, el.id, "error", "Narration has no transcript (learners who can't hear it miss the content).");
          }
        } else if (el.type === "video") {
          if (el.src && !el.muted && !(el.transcript && String(el.transcript).trim())) {
            add(i, name, el.id, "warn", "Video has no transcript. Add one unless the video already has captions and nothing is only heard.");
          }
        } else if (el.type === "button") {
          var lbl = String(el.label || "").trim();
          if (!lbl) add(i, name, el.id, "error", "Button has no label (screen readers announce nothing).");
          else if (VAGUE_LABEL.test(lbl)) add(i, name, el.id, "warn", "Button label “" + lbl + "” doesn't say what it does. Name the action or the destination.");
        }
      });
    });

    // Objectives nothing tests, and courses with questions but no objectives.
    var nQuestions = 0;
    course.slides.forEach(function (s) { (s.elements || []).forEach(function (e) { if (e.type === "question" || e.type === "roleplay") nQuestions++; }); });
    objectives.forEach(function (o, n) {
      var label = "Objective " + (n + 1);
      var txt = String(o.text || "").trim();
      if (!txt) { add(-1, null, null, "warn", label + " is empty."); return; }
      var lead = txt.replace(STEM, "");
      var verb = (lead.match(VAGUE_VERB) || [])[0];
      if (verb) {
        add(-1, null, null, "warn", label + " starts with “" + verb.toLowerCase() + "”, which you can't observe or measure. Start with what the learner does, like Identify, Explain, Choose or Respond: “" + txt.slice(0, 48) + "”");
      }
      if (nQuestions && !tested[o.id]) add(-1, null, null, "warn", label + " has no question or practice testing it: “" + txt.slice(0, 48) + "”");
    });
    if (nQuestions && !objectives.length) {
      add(-1, null, null, "warn", "Course has questions but no learning objectives. Add them in Course Settings to check that each one is tested.");
    }

    return issues;
  }

  global.MosaicA11y = {
    contrastRatio: contrastRatio,
    isLargeText: isLargeText,
    aaThreshold: aaThreshold,
    auditCourse: auditCourse
  };
})(window);
