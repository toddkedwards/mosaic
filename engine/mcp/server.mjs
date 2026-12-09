#!/usr/bin/env node
// Mosaic MCP server: lets Claude (or any MCP client) build, check, edit and
// export Mosaic courses. No dependencies; needs Node 18+.
//
// The AI writes the content. Mosaic owns the layout, runs the Course check
// (instructional design + accessibility), and exports SCORM 1.2, SCORM 2004,
// xAPI or a plain web package, using the same engine as the app.
//
// Courses are ordinary .mosaic files, so you can open anything built here in
// the Mosaic app and keep editing by hand.
//
// Run: node engine/mcp/server.mjs   (speaks MCP over stdio)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const VERSION = "0.3.3";
const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// --- Load the engine (browser IIFEs) into a small browser-like sandbox ---------
const win = { Blob, TextEncoder, TextDecoder, Uint8Array, DataView, Date, JSON, Math, Promise, console: { log() {}, warn() {}, error() {} } };
win.window = win;
win.globalThis = win;
win.fetch = async (p) => {
  const text = fs.readFileSync(path.join(ENGINE, p), "utf8");
  return { ok: true, status: 200, text: async () => text };
};
vm.createContext(win);
for (const f of ["src/model.js", "src/a11y.js", "src/presets.js", "src/spec-builder.js", "src/ai.js", "src/zip.js", "src/scorm-export.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ENGINE, f), "utf8"), win, { filename: f });
}
const { MosaicModel: Model, MosaicA11y: A11y, MosaicSpec: Spec, MosaicAI: AI, MosaicExport: Export } = win;

// --- Files ----------------------------------------------------------------------
function resolvePath(p) {
  if (!p || typeof p !== "string") throw new Error("path is required.");
  if (p.startsWith("~")) p = path.join(os.homedir(), p.slice(1));
  p = path.resolve(p);
  if (!/\.mosaic$/i.test(p)) throw new Error("Course files must end in .mosaic: " + p);
  return p;
}
function load(p) {
  const file = resolvePath(p);
  if (!fs.existsSync(file)) throw new Error("No course at " + file);
  return { file, course: Model.deserialize(fs.readFileSync(file, "utf8")) };
}
function save(file, course) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, file + ".bak"); // one step of undo
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, Model.serialize(course));
  fs.renameSync(tmp, file);
}

// --- Reading a course as text ---------------------------------------------------
function clip(s, n) { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function objLabel(course, id) {
  if (!id) return "not linked";
  const i = (course.objectives || []).findIndex((o) => o.id === id);
  return i < 0 ? "a removed objective" : "objective " + (i + 1) + " [" + id + "]";
}
function outline(course) {
  const out = [];
  out.push("# " + course.title + "  (language " + course.lang + ", pass mark " + course.passingScore + "%, " + course.slides.length + " slides)");
  out.push("", "## Objectives");
  if (!(course.objectives || []).length) out.push("(none)");
  (course.objectives || []).forEach((o, i) => out.push((i + 1) + ". " + o.text + "  [" + o.id + "]"));
  out.push("", "## Slides");
  course.slides.forEach((s, i) => {
    out.push("", "### " + (i + 1) + ". " + (s.name || "Untitled") + "  [" + s.id + "]");
    (s.elements || []).forEach((e) => {
      const id = " [" + e.id + "]" + (e.hidden ? " (hidden until triggered)" : "");
      if (e.type === "text") out.push("- text" + (e.role && e.role !== "body" ? " (" + e.role + ")" : "") + id + ": " + clip(e.text, 300));
      else if (e.type === "question") {
        out.push("- question, " + (e.kind || "single") + id + ": " + clip(e.prompt, 300));
        (e.choices || []).forEach((c, k) => {
          const right = e.kind === "multiple" ? (e.answerIndices || []).includes(k) : e.answerIndex === k;
          out.push("    " + (right ? "✓" : "·") + " " + k + ". " + clip(c, 160));
        });
        if (e.kind === "fill") out.push("    accepted: " + (e.answers || []).join(", "));
        if (e.kind === "matching") (e.pairs || []).forEach((p) => out.push("    " + clip(p.left, 60) + " → " + clip(p.right, 60)));
        out.push("    tests " + objLabel(course, e.objectiveId));
        out.push("    feedback if right: " + (clip(e.feedbackCorrect, 200) || "(none)"));
        out.push("    feedback if wrong: " + (clip(e.feedbackIncorrect, 200) || "(none)"));
      } else if (e.type === "roleplay") {
        out.push("- practice role-play" + id + ": " + clip(e.title, 80));
        out.push("    persona: " + clip(e.persona, 200));
        out.push("    scenario: " + clip(e.scenario, 200));
        out.push("    learner's goal: " + clip(e.objective, 200));
        out.push("    opening line: " + clip(e.opening, 200));
        out.push("    rubric: " + clip(e.rubric, 300));
        out.push("    tests " + objLabel(course, e.objectiveId));
      } else if (e.type === "image") out.push("- image" + id + ": " + (e.decorative ? "decorative" : "alt text: " + (clip(e.alt, 160) || "(missing)")));
      else if (e.type === "button") out.push("- button" + id + ": " + clip(e.label, 80));
      else if (e.type === "audio" || e.type === "video") out.push("- " + e.type + id + (e.transcript ? ", has transcript" : ", no transcript"));
      else if (e.type === "result") out.push("- score result" + id);
    });
  });
  return out.join("\n");
}
function checkText(course) {
  const issues = A11y.auditCourse(course);
  if (!issues.length) return "Course check: no issues.";
  const lines = issues.map((x) => "- " + (x.severity === "error" ? "ERROR" : "warn") + " · " +
    (x.slideIndex >= 0 ? "slide " + (x.slideIndex + 1) + (x.slideName ? " (" + x.slideName + ")" : "") : "course") +
    (x.elId ? " [" + x.elId + "]" : "") + ": " + x.message);
  return "Course check: " + issues.length + " issue" + (issues.length === 1 ? "" : "s") + ".\n" + lines.join("\n");
}

// --- Editing --------------------------------------------------------------------
function findEl(course, id) {
  for (const s of course.slides) for (const e of s.elements || []) if (e.id === id) return e;
  throw new Error("No element with id " + id + ". Call read_course to see the ids.");
}
function slideIndex(course, id) {
  const i = course.slides.findIndex((s) => s.id === id);
  if (i < 0) throw new Error("No slide with id " + id + ". Call read_course to see the ids.");
  return i;
}
function objectiveId(course, id) {
  if (id == null || id === "") return null;
  if (!(course.objectives || []).some((o) => o.id === id)) throw new Error("No objective with id " + id + ".");
  return id;
}
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

const OPS = {
  set_course(c, o) {
    if (has(o, "title")) c.title = String(o.title);
    if (has(o, "lang")) c.lang = String(o.lang);
    if (has(o, "passing_score")) c.passingScore = Math.max(0, Math.min(100, Number(o.passing_score) || 0));
    return "updated course settings";
  },
  set_objectives(c, o) {
    if (!Array.isArray(o.objectives)) throw new Error("set_objectives needs objectives: [text, …]");
    const old = c.objectives || [];
    c.objectives = o.objectives.map((t, i) => ({ id: old[i] ? old[i].id : Model.uid("obj"), text: String(t).trim() }));
    // Keep the learner-facing objectives slide in step: the list Mosaic drew lists every old objective.
    let shown = false;
    if (old.length) for (const s of c.slides) for (const e of s.elements || []) {
      if (e.type === "text" && old.every((x) => String(e.text || "").includes(x.text))) {
        const mark = (String(e.text).trim().match(/^(\S+)\s/) || [])[1] || "•";
        e.text = c.objectives.map((x) => mark + "  " + x.text).join("\n");
        shown = true;
      }
    }
    return "objectives set (" + c.objectives.length + "); existing ids kept by position" +
      (shown ? "; the objectives slide was updated to match" : "; no objectives list found on a slide, so only the course settings changed");
  },
  set_text(c, o) {
    const e = findEl(c, o.element_id);
    if (e.type !== "text") throw new Error(o.element_id + " is a " + e.type + ", not text.");
    e.text = String(o.text);
    return "text updated";
  },
  update_question(c, o) {
    const e = findEl(c, o.element_id);
    if (e.type !== "question") throw new Error(o.element_id + " is a " + e.type + ", not a question.");
    if (has(o, "prompt")) e.prompt = String(o.prompt);
    if (has(o, "choices")) e.choices = o.choices.map(String);
    if (has(o, "answer")) {
      if (e.kind === "multiple") e.answerIndices = (Array.isArray(o.answer) ? o.answer : [o.answer]).map(Number);
      else e.answerIndex = Number(o.answer);
    }
    if (has(o, "accepted_answers")) e.answers = o.accepted_answers.map(String);
    if (has(o, "feedback_correct")) e.feedbackCorrect = String(o.feedback_correct);
    if (has(o, "feedback_incorrect")) e.feedbackIncorrect = String(o.feedback_incorrect);
    if (has(o, "objective_id")) e.objectiveId = objectiveId(c, o.objective_id);
    return "question updated";
  },
  update_practice(c, o) {
    const e = findEl(c, o.element_id);
    if (e.type !== "roleplay") throw new Error(o.element_id + " is a " + e.type + ", not a practice role-play.");
    for (const [k, f] of [["title", "title"], ["persona", "persona"], ["scenario", "scenario"], ["goal", "objective"], ["rubric", "rubric"], ["opening", "opening"]]) {
      if (has(o, k)) e[f] = String(o[k]);
    }
    if (has(o, "objective_id")) e.objectiveId = objectiveId(c, o.objective_id);
    return "practice updated";
  },
  set_image(c, o) {
    const e = findEl(c, o.element_id);
    if (e.type !== "image") throw new Error(o.element_id + " is a " + e.type + ", not an image.");
    if (has(o, "alt")) e.alt = String(o.alt);
    if (has(o, "decorative")) e.decorative = !!o.decorative;
    return "image updated";
  },
  add_slides(c, o) {
    // Same spec shape as create_course, without a title slide or objectives slide.
    const quiz = (o.quiz || []).map((q) => Object.assign({}, q, { objective: undefined }));
    const built = Spec.build({ slides: (o.slides || []).map((s) => Object.assign({ type: "content" }, s)), quiz, practice: o.practice }, c.brand);
    const fresh = built.slides.filter((s) => (s.elements || []).length);
    // Number new quiz slides after the ones already in the course.
    let quizN = c.slides.filter((s) => /^Quiz \d+$/.test(s.name || "")).length;
    fresh.forEach((s) => { if (/^Quiz \d+$/.test(s.name || "")) s.name = "Quiz " + (++quizN); });
    // Link new questions / practice to the course's own objectives.
    let qi = 0;
    fresh.forEach((s) => s.elements.forEach((e) => {
      if (e.type === "question") { const q = (o.quiz || [])[qi++] || {}; if (q.objective_id) e.objectiveId = objectiveId(c, q.objective_id); }
      if (e.type === "roleplay" && o.practice && o.practice.objective_id) e.objectiveId = objectiveId(c, o.practice.objective_id);
    }));
    (built.variables || []).forEach((v) => { if (!(c.variables || []).some((x) => x.name === v.name)) (c.variables = c.variables || []).push(v); });
    const at = o.after_slide_id ? slideIndex(c, o.after_slide_id) + 1 : c.slides.length;
    c.slides.splice(at, 0, ...fresh);
    return "added " + fresh.length + " slide(s): " + fresh.map((s) => s.name + " [" + s.id + "]").join(", ");
  },
  delete_slide(c, o) {
    if (c.slides.length < 2) throw new Error("A course needs at least one slide.");
    const [s] = c.slides.splice(slideIndex(c, o.slide_id), 1);
    return "deleted slide " + s.name;
  },
  move_slide(c, o) {
    const from = slideIndex(c, o.slide_id);
    const to = Math.max(0, Math.min(c.slides.length - 1, Number(o.to_position) - 1));
    const [s] = c.slides.splice(from, 1);
    c.slides.splice(to, 0, s);
    return "moved " + s.name + " to position " + (to + 1);
  },
  rename_slide(c, o) {
    c.slides[slideIndex(c, o.slide_id)].name = String(o.name);
    return "slide renamed";
  }
};

// --- Tools ----------------------------------------------------------------------
const GUIDE = () => [
  "# How to build a Mosaic course",
  "",
  "You write the content as a SPEC; Mosaic lays it out. Never send coordinates or ids in a spec.",
  "Pass the spec object as the `spec` argument of create_course. These are the same rules Mosaic's own AI follows:",
  "",
  AI.specSystemPrompt().replace(/^You are an expert instructional designer\. Given a course request, design/, "Design").replace(/Respond with ONLY a JSON object \(no prose, no markdown fences\) of exactly this shape:/, "The spec has exactly this shape:"),
  "",
  "# After building",
  "- Run check_course and fix every issue with edit_course. The check flags untestable objectives (understand/know),",
  "  questions with no feedback or a giveaway answer, objectives nothing tests, missing alt text, low contrast and more.",
  "- Image layouts get a grey placeholder the author swaps for a real image in the Mosaic app.",
  "- In edit_course, objective_id / element_id / slide_id come from read_course (the [ids] in brackets).",
  "- export_course makes the LMS package. Ask the user which format their LMS takes if you don't know (SCORM 1.2 is the most widely supported).",
  "",
  "# Working alongside the app",
  "Close the course in the Mosaic app before editing it here, or reopen it afterwards; the app autosaves over the file.",
  "Every save keeps the previous version next to it as <name>.mosaic.bak."
].join("\n");

const brandSchema = {
  type: "object",
  description: "Optional brand colours (hex) and fonts. Omit for Mosaic's default look.",
  properties: {
    accent: { type: "string" }, ink: { type: "string", description: "heading colour" }, body: { type: "string", description: "body text colour" },
    bg: { type: "string", description: "slide background" }, headingFont: { type: "string" }, bodyFont: { type: "string" }
  }
};
const pathProp = { type: "string", description: "Path to a .mosaic file, e.g. ~/Documents/Courses/phishing.mosaic" };

const TOOLS = [
  {
    name: "course_guide",
    description: "Read this first. How to write a course spec for create_course: slide order, measurable objectives, application questions with feedback, a practice role-play, and the slide layouts Mosaic offers.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    run: () => GUIDE()
  },
  {
    name: "create_course",
    description: "Build a new Mosaic course from a content spec (see course_guide) and save it as a .mosaic file. Mosaic lays out every slide, links each question to the objective it tests, and returns the outline plus the Course check.",
    inputSchema: {
      type: "object", required: ["path", "spec"],
      properties: {
        path: pathProp,
        spec: { type: "object", description: "The course spec: { title, slides, quiz, practice }. Shape and rules in course_guide." },
        brand: brandSchema,
        overwrite: { type: "boolean", description: "Replace an existing file at path. Default false." }
      }
    },
    run: (a) => {
      const file = resolvePath(a.path);
      if (fs.existsSync(file) && !a.overwrite) throw new Error(file + " already exists. Pick another path, or pass overwrite: true if the user wants it replaced.");
      if (!a.spec || typeof a.spec !== "object") throw new Error("spec must be an object. See course_guide.");
      const brand = Object.assign({}, Model.makeCourse().brand, a.brand || {});
      const course = Spec.build(a.spec, brand);
      save(file, course);
      return "Saved " + file + "\n\n" + outline(course) + "\n\n" + checkText(course);
    }
  },
  {
    name: "read_course",
    description: "Read a .mosaic course as an outline: objectives, every slide, the text, questions (with the right answer, feedback and objective) and practice role-plays, each with the id edit_course needs.",
    inputSchema: { type: "object", required: ["path"], properties: { path: pathProp } },
    annotations: { readOnlyHint: true },
    run: (a) => outline(load(a.path).course)
  },
  {
    name: "check_course",
    description: "Run Mosaic's Course check: instructional design (measurable objectives, every objective tested, question feedback, giveaway answers) and accessibility (alt text, contrast, headings, transcripts, button labels).",
    inputSchema: { type: "object", required: ["path"], properties: { path: pathProp } },
    annotations: { readOnlyHint: true },
    run: (a) => checkText(load(a.path).course)
  },
  {
    name: "edit_course",
    description: "Change an existing course with a list of operations, applied in order and saved together (all or nothing). Ids come from read_course. Operations:\n" +
      "- set_course {title?, lang?, passing_score?}\n" +
      "- set_objectives {objectives: [text]}  (replaces the list; ids are kept by position)\n" +
      "- set_text {element_id, text}\n" +
      "- update_question {element_id, prompt?, choices?, answer? (0-based index, or array for multiple), accepted_answers? (fill-in), feedback_correct?, feedback_incorrect?, objective_id?}\n" +
      "- update_practice {element_id, title?, persona?, scenario?, goal?, rubric?, opening?, objective_id?}\n" +
      "- set_image {element_id, alt?, decorative?}\n" +
      "- add_slides {slides?: [content slides as in the spec], quiz?: [questions as in the spec but with objective_id], practice?: {…, objective_id}, after_slide_id?}\n" +
      "- delete_slide {slide_id} · move_slide {slide_id, to_position (1-based)} · rename_slide {slide_id, name}",
    inputSchema: {
      type: "object", required: ["path", "ops"],
      properties: {
        path: pathProp,
        ops: { type: "array", items: { type: "object", required: ["op"], properties: { op: { type: "string", enum: Object.keys(OPS) } } } }
      }
    },
    run: (a) => {
      const { file, course } = load(a.path);
      if (!Array.isArray(a.ops) || !a.ops.length) throw new Error("ops must be a non-empty list.");
      const done = a.ops.map((o, i) => {
        const fn = OPS[o && o.op];
        if (!fn) throw new Error("Operation " + (i + 1) + ": unknown op " + JSON.stringify(o && o.op) + ". Valid: " + Object.keys(OPS).join(", "));
        try { return (i + 1) + ". " + fn(course, o); } catch (e) { throw new Error("Operation " + (i + 1) + " (" + o.op + "): " + e.message + " Nothing was saved."); }
      });
      save(file, course);
      return "Saved " + file + "\n" + done.join("\n") + "\n\n" + checkText(course);
    }
  },
  {
    name: "export_course",
    description: "Export a course as an LMS package (.zip): scorm12 (most LMSs), scorm2004, xapi (needs an LRS), or web (plain HTML, no LMS). Uses the same exporter as the app.",
    inputSchema: {
      type: "object", required: ["path", "format"],
      properties: {
        path: pathProp,
        format: { type: "string", enum: ["scorm12", "scorm2004", "xapi", "web"] },
        out_dir: { type: "string", description: "Folder for the .zip. Default: next to the course." }
      }
    },
    run: async (a) => {
      const { file, course } = load(a.path);
      let dir = a.out_dir ? (a.out_dir.startsWith("~") ? path.join(os.homedir(), a.out_dir.slice(1)) : path.resolve(a.out_dir)) : path.dirname(file);
      fs.mkdirSync(dir, { recursive: true });
      if (!course.packageId) { Export.packageId(course); save(file, course); } // pin the LMS ID so re-exports update in place
      const blob = await Export.buildBlob(course, a.format);
      const out = path.join(dir, Export.slug(course.title) + Export.suffix(a.format) + ".zip");
      fs.writeFileSync(out, Buffer.from(await blob.arrayBuffer()));
      const errors = A11y.auditCourse(course).filter((x) => x.severity === "error").length;
      return "Exported " + out + (errors ? "\nNote: the Course check still has " + errors + " error(s). Run check_course before this goes to learners." : "");
    }
  }
];

// --- MCP over stdio (JSON-RPC 2.0, one message per line) --------------------------
const INSTRUCTIONS = "Mosaic builds e-learning courses as .mosaic files and exports them for an LMS. " +
  "Call course_guide before your first create_course. You write the content; Mosaic owns layout. " +
  "After creating or editing, read the Course check in the result and fix what it flags before exporting.";

function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }
function reply(id, result) { send({ jsonrpc: "2.0", id, result }); }
function fail(id, code, message) { send({ jsonrpc: "2.0", id, error: { code, message } }); }

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications need no answer
  try {
    if (method === "initialize") {
      return reply(id, {
        protocolVersion: (params && params.protocolVersion) || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "mosaic", title: "Mosaic course builder", version: VERSION },
        instructions: INSTRUCTIONS
      });
    }
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") {
      return reply(id, { tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, ...(annotations ? { annotations } : {}) })) });
    }
    if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === (params && params.name));
      if (!tool) return fail(id, -32602, "Unknown tool: " + (params && params.name));
      try {
        const text = await tool.run((params && params.arguments) || {});
        return reply(id, { content: [{ type: "text", text }] });
      } catch (e) {
        return reply(id, { content: [{ type: "text", text: e.message }], isError: true });
      }
    }
    if (method === "resources/list") return reply(id, { resources: [] });
    if (method === "prompts/list") return reply(id, { prompts: [] });
    return fail(id, -32601, "Method not found: " + method);
  } catch (e) {
    return fail(id, -32603, e.message);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch (e) { return fail(null, -32700, "Parse error"); }
  handle(msg);
});
