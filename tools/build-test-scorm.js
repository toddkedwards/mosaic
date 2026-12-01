/*
 * Dev tool: build a SCORM 1.2 test package that exercises the risky published
 * paths (button actions + all five question kinds) using the engine's REAL
 * export pipeline. Output is identical to what the app's Share → Export SCORM
 * produces. Run: node tools/build-test-scorm.js
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const ENG = path.join(__dirname, "..", "engine");

// The engine modules are browser IIFEs that attach to `window`.
global.window = global;
// Shim fetch so loadAssets() can read the runtime files off disk.
global.fetch = function (p) {
  return Promise.resolve({
    ok: true, status: 200,
    text: function () { return Promise.resolve(fs.readFileSync(path.join(ENG, p), "utf8")); }
  });
};
function load(rel) { eval(fs.readFileSync(path.join(ENG, rel), "utf8")); }
load("src/model.js");
load("src/zip.js");
load("src/scorm-export.js");

const M = window.MosaicModel, X = window.MosaicExport;
const txt = (o) => M.makeElement("text", o);
const btn = (o) => M.makeElement("button", o);
const q = (o) => M.makeElement("question", o);

const slides = [
  M.makeSlide({ name: "Title", duration: 5, lockNext: true, elements: [ // Next locked → must use Start
    txt({ x: 80, y: 120, w: 800, h: 90, text: "Mosaic SCORM test", role: "heading1", fontSize: 56, align: "center" }),
    txt({ x: 80, y: 230, w: 800, h: 60, text: "Buttons + all five question types.", role: "body", fontSize: 26, align: "center" }),
    btn({ x: 380, y: 360, w: 200, h: 60, label: "Start", variant: "filled", action: { type: "next" } })
  ] }),
  M.makeSlide({ name: "Button actions", duration: 5, elements: [
    txt({ x: 80, y: 70, w: 800, h: 70, text: "Button actions", role: "heading2", fontSize: 40, align: "center" }),
    btn({ x: 110, y: 220, w: 190, h: 56, label: "Back", variant: "outline", action: { type: "prev" } }),
    btn({ x: 330, y: 220, w: 250, h: 56, label: "Jump to results", variant: "filled", action: { type: "goto", slide: 7 } }),
    btn({ x: 620, y: 220, w: 220, h: 56, label: "Open a link", variant: "text", action: { type: "url", url: "https://example.com" } }),
    btn({ x: 380, y: 360, w: 200, h: 56, label: "Next", variant: "filled", action: { type: "next" } })
  ] }),
  (function () { // Interaction demo: reveal (toggle) + hover state + set-state/disabled
    const hint = txt({ x: 120, y: 320, w: 720, h: 70, text: "Revealed! A triangle has 3 sides.", role: "body", fontSize: 28, align: "center", hidden: true });
    const box = M.makeElement("rect", { x: 360, y: 190, w: 240, h: 90, fill: "#3b6ef5", radius: 12,
      states: { hover: { fill: "#1a3f8f" }, disabled: { opacity: 0.35 } },           // darken on hover; grey when disabled
      triggers: [{ event: "click", action: "toggle", target: hint.id }] });
    const disable = txt({ x: 60, y: 430, w: 840, h: 36, text: "(Click this line to disable the blue box)", role: "body", fontSize: 18, align: "center",
      triggers: [{ event: "click", action: "setState", target: box.id, state: "disabled" }] });
    return M.makeSlide({ name: "Interaction (reveal)", duration: 5, elements: [
      txt({ x: 60, y: 80, w: 840, h: 80, text: "How many sides does a triangle have? Tap the blue box (it darkens on hover).", role: "heading3", fontSize: 28, align: "center" }),
      box, hint, disable
    ] });
  })(),
  M.makeSlide({ name: "Single choice", duration: 5, elements: [
    q({ x: 80, y: 80, w: 800, h: 380, kind: "single", prompt: "Which of these is a primary color?",
        choices: ["Green", "Blue", "Orange"], answerIndex: 1, points: 100 })
  ] }),
  M.makeSlide({ name: "Multiple response", duration: 5, elements: [
    q({ x: 80, y: 70, w: 800, h: 410, kind: "multiple", prompt: "Select all the even numbers.",
        choices: ["2", "3", "4", "7"], answerIndices: [0, 2], points: 100 })
  ] }),
  M.makeSlide({ name: "True / False", duration: 5, elements: [
    q({ x: 80, y: 90, w: 800, h: 300, kind: "truefalse", prompt: "The sky is blue on a clear day.", answerIndex: 0, points: 100 })
  ] }),
  M.makeSlide({ name: "Fill in the blank", duration: 5, elements: [
    q({ x: 80, y: 90, w: 800, h: 300, kind: "fill", prompt: "Type the capital of France.",
        answers: ["Paris"], caseSensitive: false, points: 100 })
  ] }),
  M.makeSlide({ name: "Matching + submit", duration: 5, elements: [
    q({ x: 80, y: 50, w: 800, h: 350, kind: "matching", prompt: "Match each country to its capital.",
        pairs: [{ left: "France", right: "Paris" }, { left: "Japan", right: "Tokyo" }, { left: "Egypt", right: "Cairo" }], points: 100 }),
    btn({ x: 340, y: 430, w: 280, h: 56, label: "Submit / score quiz", variant: "filled", action: { type: "submit" } })
  ] }),
  (function () { // Realistic TABS: click a tab → show its panel, hide the others, mark it selected
    const panels = [
      "Overview — what this course covers.",
      "Objectives — what you'll be able to do.",
      "Audience — who this is for."
    ].map(function (t, i) { return M.makeElement("text", { x: 80, y: 240, w: 800, h: 200, text: t, role: "body", fontSize: 26, hidden: i !== 0 }); });
    const tabs = ["Overview", "Objectives", "Audience"].map(function (label, i) {
      return M.makeElement("button", { x: 80 + i * 230, y: 150, w: 210, h: 56, label: label, variant: "filled",
        fill: "#c9d3e8", color: "#1c2430", states: { selected: { fill: "#3b6ef5", color: "#ffffff" } } });
    });
    tabs.forEach(function (tab, i) {
      const trigs = [];
      panels.forEach(function (p, j) { trigs.push({ event: "click", action: (i === j ? "show" : "hide"), target: p.id }); });
      tabs.forEach(function (t, j) { trigs.push({ event: "click", action: "setState", target: t.id, state: (i === j ? "selected" : "normal") }); });
      tab.triggers = trigs;
    });
    return M.makeSlide({ name: "Tabs interaction", duration: 5, elements: [
      txt({ x: 60, y: 70, w: 840, h: 60, text: "Tabs — click a tab to switch panels", role: "heading3", fontSize: 28, align: "center" })
    ].concat(tabs).concat(panels) });
  })()
];

const course = M.makeCourse({ title: "Mosaic SCORM Test", lang: "en", passingScore: 70, requireAnswers: true, slides: slides });

// Output INTO the project (never the Desktop) — see the "files in project" rule.
const OUT_DIR = path.join(__dirname, "..", "build", "test-exports");
fs.mkdirSync(OUT_DIR, { recursive: true });
const STANDARDS = ["scorm12", "scorm2004", "xapi", "web"];
Promise.all(STANDARDS.map(function (std) {
  return X.buildBlob(course, std).then((b) => b.arrayBuffer()).then((buf) => {
    const out = path.join(OUT_DIR, X.slug(course.title) + X.suffix(std) + ".zip");
    fs.writeFileSync(out, Buffer.from(buf));
    return std + " -> " + out + " (" + Buffer.from(buf).length + " bytes)";
  });
})).then(function (lines) {
  console.log("WROTE:\n  " + lines.join("\n  "));
  console.log("5 questions x 100 pts = 500; passing score 70%.");
}).catch((e) => { console.error("FAIL", e); process.exit(1); });
