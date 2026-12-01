// Build SCORM 1.2, SCORM 2004 and xAPI packages for a .mosaic course without
// opening the app. Uses the exact same exporter the editor uses.
//
//   node tools/build-packages.mjs demos/spot-the-phish.mosaic [out-dir]
//
// Handy for testing exports in an LMS or in CI.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const engine = path.join(root, "engine");
const [, , coursePath, outDir = "out"] = process.argv;
if (!coursePath) {
  console.error("usage: node tools/build-packages.mjs <course.mosaic> [out-dir]");
  process.exit(1);
}

// A tiny browser-like global: the exporter needs window, Blob and fetch.
const win = { Blob, TextEncoder, Uint8Array, DataView, Date };
win.window = win;
win.fetch = async (p) => {
  const text = fs.readFileSync(path.join(engine, p), "utf8");
  return { ok: true, status: 200, text: async () => text };
};
vm.createContext(win);
for (const f of ["src/model.js", "src/zip.js", "src/scorm-export.js"]) {
  vm.runInContext(fs.readFileSync(path.join(engine, f), "utf8"), win, { filename: f });
}

const course = win.MosaicModel.deserialize(fs.readFileSync(coursePath, "utf8"));
fs.mkdirSync(outDir, { recursive: true });
for (const std of ["scorm12", "scorm2004", "xapi"]) {
  const blob = await win.MosaicExport.buildBlob(course, std);
  const file = path.join(outDir, win.MosaicExport.slug(course.title) + win.MosaicExport.suffix(std) + ".zip");
  fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
  console.log("built", file);
}
