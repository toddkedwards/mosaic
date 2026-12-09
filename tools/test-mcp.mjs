// End-to-end test of the Mosaic MCP server: node tools/test-mcp.mjs
// Builds, edits, checks and exports a course in a temporary folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), "..");
const SP = fs.mkdtempSync(nodePath.join(os.tmpdir(), "mosaic-mcp-"));
fs.mkdirSync(SP + "/mcptest");
const srv = spawn(process.execPath, [nodePath.join(root, "engine/mcp/server.mjs")], { stdio: ["pipe", "pipe", "inherit"] });
let buf = "", waiters = {}, n = 0;
srv.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiters[m.id]?.(m); } });
const call = (method, params) => new Promise((r) => { const id = ++n; waiters[id] = r; srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
const tool = async (name, args) => { const r = await call("tools/call", { name, arguments: args }); return (r.result.isError ? "ERROR: " : "") + r.result.content[0].text; };
const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
assert.equal(init.result.serverInfo.name, "mosaic");
assert.deepEqual((await call("tools/list", {})).result.tools.map((t) => t.name), ["course_guide", "create_course", "read_course", "check_course", "edit_course", "export_course"]);
assert.match(await tool("course_guide", {}), /measurable action verb/);
const path = SP + "/mcptest/deescalation.mosaic";
const spec = {
  title: "De-escalating an upset customer",
  slides: [
    { type: "title", heading: "De-escalating an upset customer", subtitle: "Calm the situation in the first 60 seconds." },
    { type: "content", layout: "checklist", heading: "Learning objectives", body: "By the end of this course, you'll be able to:", bullets: ["Acknowledge the customer's feeling before solving", "Choose a next step the customer can see", "Understand when to call a manager"] },
    { type: "content", layout: "big-quote", heading: "The first move", body: "People calm down when they feel heard, not when they're corrected." },
    { type: "content", layout: "two-column", heading: "What to say", body: "Name the feeling, then the next step.", bullets: ["\"That's frustrating, I'd be upset too.\"", "\"Here's what I'll do right now.\""] }
  ],
  quiz: [
    { kind: "single", prompt: "A customer snaps: 'This is the third time!' What do you say first?", choices: ["Let me check the policy", "That's frustrating, I hear you", "Please calm down first", "All of the above"], answer: 1, objective: 0, feedbackCorrect: "Naming the feeling lowers the temperature.", feedbackIncorrect: "Policy and 'calm down' both feel like being corrected." }
  ],
  practice: { title: "Practice: the third return", persona: "A tired customer returning a broken blender for the third time.", scenario: "The learner is at the returns desk.", objective: "Calm the customer and offer a clear next step.", rubric: "PASS if the learner acknowledges the frustration AND offers a concrete next step. Otherwise FAIL.", opening: "This is the third time I've been here!", tests: 1 }
};
const created = await tool("create_course", { path, spec, brand: { accent: "#0f766e" } });
assert.match(created, /Saved .*6 slides/s);
assert.match(created, /starts with “understand”/);
assert.match(created, /all of the above/);
assert.match(await tool("create_course", { path, spec }), /^ERROR: .*already exists/);
const outline = await tool("read_course", { path });
const qid = outline.match(/question, single \[(el-[^\]]+)\]/)[1];
const objs = [...outline.matchAll(/\[(obj-[^\]]+)\]/g)].map((m) => m[1]);
const quizSlide = outline.match(/### \d+\. Quiz 1  \[([^\]]+)\]/)[1];
const edited = await tool("edit_course", { path, ops: [
  { op: "set_objectives", objectives: ["Acknowledge the customer's feeling before solving", "Choose a next step the customer can see", "Decide when to call a manager"] },
  { op: "update_question", element_id: qid, choices: ["Let me check the policy", "That's frustrating, I hear you", "Please calm down first", "I'll get my manager"] },
  { op: "add_slides", after_slide_id: quizSlide, quiz: [{ kind: "single", prompt: "The customer starts shouting at a coworker. What now?", choices: ["Keep explaining policy", "Call your manager over", "Walk away quietly", "Raise your own voice"], answer: 1, objective_id: objs[2], feedbackCorrect: "Safety first: shouting at staff is a manager call.", feedbackIncorrect: "Once it's unsafe, it's not yours to solve alone." }] }
] });
assert.match(edited, /objectives slide was updated/);
assert.match(edited, /Quiz 2/);
assert.match(edited, /Course check: no issues/);
assert.match(await tool("edit_course", { path, ops: [{ op: "set_text", element_id: "nope", text: "x" }] }), /^ERROR: .*Nothing was saved/);
assert.ok(fs.existsSync(path + ".bak"));
for (const f of ["scorm12", "scorm2004", "xapi", "web"]) {
  const r = await tool("export_course", { path, format: f, out_dir: SP + "/mcptest/out" });
  assert.match(r, /^Exported .*\.zip/);
  assert.ok(fs.statSync(r.match(/^Exported (.*\.zip)/)[1]).size > 50000);
}
// The LMS ID is pinned on first export, so renaming the course still updates it in place.
const manifestId = (zip) => fs.readFileSync(zip, "latin1").match(/<manifest identifier="([^"]+)"/)[1];
const pinned = JSON.parse(fs.readFileSync(path, "utf8")).packageId;
assert.ok(pinned && pinned.startsWith("mosaic."), "packageId saved with the course");
const first = (await tool("export_course", { path, format: "scorm12", out_dir: SP + "/mcptest/v1" })).match(/^Exported (.*\.zip)/)[1];
const renamed = JSON.parse(fs.readFileSync(path, "utf8")); renamed.title = "A Completely New Title"; fs.writeFileSync(path, JSON.stringify(renamed));
const second = (await tool("export_course", { path, format: "scorm2004", out_dir: SP + "/mcptest/v2" })).match(/^Exported (.*\.zip)/)[1];
assert.equal(manifestId(first), pinned);
assert.equal(manifestId(second), pinned, "renaming must not change the LMS ID");
// An older course with no saved ID keeps the title-based ID it always had.
const old = JSON.parse(fs.readFileSync(path, "utf8")); delete old.packageId; old.title = "Customer Complaints 101"; fs.writeFileSync(path, JSON.stringify(old));
const third = (await tool("export_course", { path, format: "scorm12", out_dir: SP + "/mcptest/v3" })).match(/^Exported (.*\.zip)/)[1];
assert.equal(manifestId(third), "mosaic.customer-complaints-101");
assert.equal(JSON.parse(fs.readFileSync(path, "utf8")).packageId, "mosaic.customer-complaints-101");
srv.kill();
fs.rmSync(SP, { recursive: true, force: true });
console.log("MCP server: all checks passed");
