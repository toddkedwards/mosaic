/*
 * Mosaic — course-from-spec builder (SHARED by the editor's "Describe a course"
 * and the MCP server, so a course an AI builds through either door comes out
 * with the same layouts).
 *
 * MosaicSpec.build(spec, brand) turns a content-only SPEC (title, slides with a
 * layout, quiz, practice) into a real Mosaic course. The spec never carries
 * coordinates or IDs; Mosaic owns the layout, so it always looks designed.
 */
(function (global) {
  "use strict";
  var Model = global.MosaicModel;

  function build(spec, brandIn) {
    spec = spec || {};
    var brand = brandIn || {};
    var ink = brand.ink || "#1c2430", body = brand.body || "#5b6675";
    var accent = brand.accent || "#3b6ef5";
    var bg = brand.bg || "#ffffff";
    // Surface fills that read on the brand background (dark packs included).
    var S = (global.MosaicPresets && global.MosaicPresets.surfaces)
      ? global.MosaicPresets.surfaces(brand)
      : { head: "#eef1f7", panel: "#f6f8fc", hint: "#9aa3b2" };
    var slides = [], vars = [];
    function slide(name, els) { return Model.makeSlide({ name: name, background: bg, elements: els }); }

    var ts = (spec.slides || []).filter(function (s) { return s.type === "title"; })[0];
    if (ts) {
      slides.push(slide("Title", [
        Model.makeElement("text", { text: ts.heading || spec.title || "Untitled", role: "heading1", x: 80, y: 190, w: 800, h: 90, fontSize: 44, bold: true, align: "center", color: ink }),
        Model.makeElement("text", { text: ts.subtitle || "", x: 80, y: 300, w: 800, h: 50, fontSize: 20, align: "center", color: body })
      ]));
    }
    // --- Content-slide layouts (Level B): the LLM picks a "layout" per slide from a
    // curated set; Mosaic owns the coordinates/styling so it always looks designed.
    // Unknown/missing layout, or one missing its required data, falls back to standard.
    function T(o) { return Model.makeElement("text", o); }
    // Small accent-colored labels must still pass AA contrast (4.5:1) on the
    // slide background: darken (or lighten, on dark packs) until they do.
    function readable(color, ground) {
      var A = global.MosaicA11y; if (!A || !A.contrastRatio(color, ground)) return color;
      var c = color, dark = A.contrastRatio("#ffffff", ground) < A.contrastRatio("#000000", ground);
      for (var i = 0; i < 20 && A.contrastRatio(c, ground) < 4.6; i++) {
        var n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, f = dark ? 0.9 : 1.1;
        r = Math.round(dark ? r * f : r + (255 - r) * 0.1); g = Math.round(dark ? g * f : g + (255 - g) * 0.1); b = Math.round(dark ? b * f : b + (255 - b) * 0.1);
        c = "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
      }
      return c;
    }
    function bulletsText(arr, mark) { return (arr || []).map(function (b) { return (mark || "•") + "  " + b; }).join("\n"); }
    function heading(s) { return T({ text: s.heading || "", role: "heading1", x: 60, y: 50, w: 840, h: 60, fontSize: 32, bold: true, color: ink }); }
    function contentElements(s) {
      var lay = s.layout || "standard";
      var hasBody = !!(s.body && String(s.body).trim());
      var hasBul = !!(s.bullets && s.bullets.length);
      // Graceful fallbacks when a layout's required data is absent.
      if (lay === "big-stat" && !(s.stat && s.stat.value != null && s.stat.value !== "")) lay = hasBul ? "checklist" : "standard";
      if (lay === "two-column" && !(hasBody && hasBul)) lay = "standard";
      if ((lay === "big-quote") && !hasBody) lay = "standard";
      // Dense content doesn't fit a cramped half-width column — give it the full
      // width instead of clipping. (Measures the actual bullet/body text.)
      var textLen = (hasBul ? s.bullets.join(" ").length : 0) + (hasBody ? String(s.body).length : 0);
      if ((lay === "image-left" || lay === "image-right" || lay === "two-column") &&
          ((hasBul && s.bullets.length > 3) || textLen > 220)) lay = "standard";
      var e = [];

      if (lay === "big-quote") {
        e.push(T({ text: (s.heading || "").toUpperCase(), role: "heading1", x: 120, y: 74, w: 720, h: 28, fontSize: 15, bold: true, align: "center", color: readable(accent, bg) }));
        e.push(T({ text: s.body, x: 110, y: 150, w: 740, h: 240, fontSize: 34, align: "center", color: ink, lineHeight: 1.35 }));
        if (hasBul) e.push(T({ text: bulletsText(s.bullets), x: 180, y: 408, w: 600, h: 90, fontSize: 17, align: "center", color: body, lineHeight: 1.5 }));
        return e;
      }
      if (lay === "big-stat") {
        e.push(T({ text: (s.heading || "").toUpperCase(), role: "heading1", x: 60, y: 66, w: 840, h: 26, fontSize: 15, bold: true, align: "center", color: readable(body, bg) }));
        e.push(T({ text: String(s.stat.value), x: 60, y: 118, w: 840, h: 128, fontSize: 96, bold: true, align: "center", color: accent }));
        if (s.stat.caption) e.push(T({ text: s.stat.caption, x: 120, y: 268, w: 720, h: 44, fontSize: 24, align: "center", color: ink }));
        if (hasBody) e.push(T({ text: s.body, x: 180, y: 340, w: 600, h: 120, fontSize: 18, align: "center", color: body, lineHeight: 1.5 }));
        return e;
      }
      if (lay === "checklist") {
        e.push(heading(s));
        var cy = 128;
        if (hasBody) { e.push(T({ text: s.body, x: 60, y: cy, w: 840, h: 52, fontSize: 19, color: body })); cy += 64; }
        var rows = hasBul ? s.bullets.length : 1;
        var cardH = Math.min(370, 44 + rows * 46);
        e.push(Model.makeElement("rect", { x: 60, y: cy, w: 840, h: cardH, fill: S.panel, radius: 16 }));
        if (hasBul) e.push(T({ text: bulletsText(s.bullets, "✓"), x: 96, y: cy + 22, w: 768, h: cardH - 40, fontSize: 20, lineHeight: 1.8, color: ink }));
        return e;
      }
      if (lay === "image-left" || lay === "image-right") {
        e.push(heading(s));
        var imgLeft = lay === "image-left";
        var imgX = imgLeft ? 60 : 520, colX = imgLeft ? 500 : 60;
        e.push(Model.makeElement("rect", { x: imgX, y: 140, w: 380, h: 300, fill: S.head, radius: 16 }));
        e.push(T({ text: "Replace with an image", x: imgX, y: 276, w: 380, h: 30, fontSize: 15, align: "center", color: readable(S.hint, S.head) }));
        var cy2 = 150;
        if (hasBody) { e.push(T({ text: s.body, x: colX, y: cy2, w: 400, h: 150, fontSize: 18, color: body, lineHeight: 1.5 })); cy2 += 150; }
        if (hasBul) e.push(T({ text: bulletsText(s.bullets), x: colX, y: cy2, w: 400, h: 280, fontSize: 17, lineHeight: 1.55, color: ink }));
        return e;
      }
      if (lay === "two-column") {
        e.push(heading(s));
        e.push(T({ text: s.body, x: 60, y: 140, w: 400, h: 320, fontSize: 19, color: body, lineHeight: 1.5 }));
        e.push(T({ text: bulletsText(s.bullets), x: 520, y: 140, w: 380, h: 320, fontSize: 19, lineHeight: 1.7, color: ink }));
        return e;
      }
      // standard (default)
      e.push(heading(s));
      var y = 132;
      if (hasBody) { e.push(T({ text: s.body, x: 60, y: y, w: 840, h: 110, fontSize: 20, color: body })); y += 120; }
      if (hasBul) e.push(T({ text: bulletsText(s.bullets), x: 60, y: y, w: 840, h: 220, fontSize: 20, lineHeight: 1.5, color: ink }));
      return e;
    }
    (spec.slides || []).filter(function (s) { return s.type === "content"; }).forEach(function (s, i) {
      var nm = (s.heading || "").trim();
      if (nm.length > 32) nm = nm.slice(0, 31).trim() + "…";
      slides.push(slide(nm || ("Slide " + (i + 2)), contentElements(s)));
    });
    // The "Learning objectives" slide's bullets become the course's objectives,
    // and each quiz question links to the one it tests (the AI gives an index).
    var objSlide = (spec.slides || []).filter(function (s) {
      return s.type === "content" && /objective/i.test(s.heading || "") && s.bullets && s.bullets.length;
    })[0];
    var objectives = objSlide ? objSlide.bullets.map(function (b) { return { id: Model.uid("obj"), text: String(b).trim() }; }).filter(function (o) { return o.text; }) : [];
    (spec.quiz || []).forEach(function (q, i) {
      var o = { kind: q.kind || "single", prompt: q.prompt || "Question?", x: 120, y: 92, w: 720, h: 340 };
      var oi = typeof q.objective === "number" ? q.objective : parseInt(q.objective, 10);
      if (objectives[oi]) o.objectiveId = objectives[oi].id;
      if (q.feedbackCorrect) o.feedbackCorrect = String(q.feedbackCorrect).trim();
      if (q.feedbackIncorrect) o.feedbackIncorrect = String(q.feedbackIncorrect).trim();
      if (o.kind === "multiple") { o.choices = q.choices || ["A", "B"]; o.answerIndices = Array.isArray(q.answer) ? q.answer : [q.answer || 0]; }
      else if (o.kind === "truefalse") { o.answerIndex = (typeof q.answer === "number") ? q.answer : 0; }
      else { o.choices = q.choices || ["A", "B"]; o.answerIndex = (typeof q.answer === "number") ? q.answer : 0; }
      slides.push(slide("Quiz " + (i + 1), [
        Model.makeElement("text", { text: "Knowledge check", role: "heading2", x: 60, y: 36, w: 840, h: 40, fontSize: 22, bold: true, color: ink }),
        Model.makeElement("question", o)
      ]));
    });
    var p = spec.practice;
    if (p) {
      vars.push({ name: "passed", type: "boolean", value: false });
      var rp = Model.makeElement("roleplay", { x: 60, y: 150, w: 560, h: 330, passVar: "passed", title: p.title || "Practice",
        persona: p.persona || "", scenario: p.scenario || "", objective: p.objective || "", rubric: p.rubric || "", opening: p.opening || "" });
      var pti = typeof p.tests === "number" ? p.tests : parseInt(p.tests, 10);
      if (objectives[pti]) rp.objectiveId = objectives[pti].id;
      var okR = Model.makeElement("rect", { x: 648, y: 150, w: 252, h: 150, fill: "#e7f7ee", radius: 14 }); okR.hidden = true;
      var okT = Model.makeElement("text", { text: "✓ Nicely done — you applied it well.", x: 668, y: 170, w: 212, h: 120, fontSize: 16, bold: true, color: "#177245" }); okT.hidden = true;
      var noR = Model.makeElement("rect", { x: 648, y: 150, w: 252, h: 150, fill: "#fde8e6", radius: 14 }); noR.hidden = true;
      var noT = Model.makeElement("text", { text: "Not quite — review the key ideas and try again.", x: 668, y: 170, w: 212, h: 120, fontSize: 16, bold: true, color: "#a23a2e" }); noT.hidden = true;
      rp.triggers = [
        { event: "complete", action: "show", target: okR.id, cond: { varName: "passed", op: "=", value: "true" } },
        { event: "complete", action: "show", target: okT.id, cond: { varName: "passed", op: "=", value: "true" } },
        { event: "complete", action: "show", target: noR.id, cond: { varName: "passed", op: "=", value: "false" } },
        { event: "complete", action: "show", target: noT.id, cond: { varName: "passed", op: "=", value: "false" } }
      ];
      slides.push(slide("Practice", [
        Model.makeElement("text", { text: "Now you try", role: "heading1", x: 60, y: 50, w: 840, h: 60, fontSize: 30, bold: true, color: ink }),
        rp, okR, okT, noR, noT
      ]));
    }
    if (!slides.length) slides.push(slide("Slide 1", []));
    var course = Model.makeCourse({ title: spec.title || "Generated course", slides: slides, objectives: objectives });
    course.variables = vars;
    // Carry the active brand kit into the generated course (style packs flow
    // through generation; without this the new course reverts to defaults).
    if (brandIn) course.brand = JSON.parse(JSON.stringify(brandIn));
    return course;
  }

  global.MosaicSpec = { build: build };
})(typeof window !== "undefined" ? window : globalThis);
