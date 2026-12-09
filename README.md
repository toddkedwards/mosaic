# Mosaic

**A free, open-source e-learning builder for instructional designers.** Design slides on a canvas, add quizzes and AI role-play practice, and export a SCORM or xAPI package that runs in any LMS.

Mosaic runs as a Mac app or in any browser. It has no accounts, no subscription, and no build step. Your courses are plain `.mosaic` files you own.

Mosaic is part of [Pedagrade](https://pedagrade.com), tools for instructional designers. Website: [pedagrade.com/mosaic](https://pedagrade.com/mosaic/)

## What it does

- **Build it on a canvas.** Text, shapes, images, buttons, audio and a timeline, with interaction presets (tabs, accordion, click-to-reveal, hotspots, branching scenarios) that are ordinary editable elements, not black boxes.
- **Or describe it.** Describe a course, or drop in a document, and AI drafts an editable course: objectives, content slides, a quiz and a practice role-play. Then you refine it on the canvas.
- **Practice Mode.** Learners talk to an AI character (an upset customer, a phishing caller, an employee getting hard feedback) and get a pass or fail against your rubric. On the Mac, learners can speak their replies.
- **Quizzes.** Single and multiple choice, true/false, fill in the blank, matching, and drag and drop. Choices shuffle for each learner.
- **Objectives.** List the course's learning objectives and link each question to the one it tests. AI-drafted courses come with this filled in.
- **Export.** SCORM 1.2, SCORM 2004, xAPI (Tin Can), or a plain web build. Packages report completion, pass or fail, and score, and they resume where the learner left off. Each answer is reported too: SCORM packages record it as an interaction, and xAPI packages send an "answered" statement, both naming the objective it tests. SCORM packages also report a score for each objective. Question IDs stay the same when you edit and re-export, so reports keep lining up.
- **Use it from Claude.** Mosaic includes an MCP server, so Claude or any AI app that supports MCP can build, check, edit and export courses for you. The AI writes the content; Mosaic lays it out and runs the Course check. See [Use Mosaic from Claude](engine/mcp/README.md).
- **Course check.** Before you export, it flags instructional design problems (objectives you can't measure, objectives nothing tests, questions with no feedback, "all of the above", a right answer that gives itself away) and accessibility problems (contrast, missing alt text, headings, narration or video with no transcript, vague button labels).
- **Transcripts.** Add a transcript to narration or video, and learners can open it under the slide. Narration made from a script uses the script.
- **Auto-save.** Once a course is opened from or saved to a `.mosaic` file, every change is written back to that file. This works in the Mac app and in Chrome or Edge.

## Download

Get the signed Mac app from [Releases](https://github.com/toddkedwards/mosaic/releases). It needs macOS 14 (Sonoma) or newer.

## Run it in a browser

```bash
cd engine
python3 -m http.server 8000
```

Then open http://localhost:8000. (Opening `index.html` straight from the file system won't work, because the exporter loads its files over HTTP.)

## Build the Mac app

The Xcode project is generated from `app/project.yml` with [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```bash
brew install xcodegen
cd app
xcodegen generate
open Mosaic.xcodeproj
```

Set your signing team, then Run. `run-mosaic.command` builds and launches a debug copy in one step, and `scripts/package-dmg.sh` makes a signed, notarized download if you have an Apple Developer ID.

## AI: your choice, or none

AI is optional. Without it, Mosaic runs a built-in offline demo so you can try every feature. To turn it on, open **Settings > AI** and pick one:

- **A local model (free, private).** Any server that speaks the OpenAI chat format: [Ollama](https://ollama.com), [LM Studio](https://lmstudio.ai), llama.cpp or vLLM. Nothing leaves your computer. Models of 14B or larger write noticeably better courses.
- **Claude, with your own API key.** The key is stored only on your machine and is never saved into courses or exports.

A published course can also use AI for its Practice role-plays. Edit `config.js` inside the exported package to point it at your own AI proxy. Never ship a real API key to learners.

## Test what you export

- `node tools/build-packages.mjs demos/spot-the-phish.mosaic out/` builds SCORM 1.2, SCORM 2004 and xAPI packages from any course file, without opening the app.
- `node tools/build-test-scorm.js` builds a test package that uses every question type.
- **Check with Pedagrade** (in the Share menu) hands your course to [Pedagrade](https://pedagrade.com), a course checker from the person who started Mosaic. It can review the design against your objectives, or play the finished package in a test LMS and report what the LMS heard.

## How it's put together

| Folder | What's in it |
| --- | --- |
| `engine/` | The whole editor and player: plain HTML, CSS and JavaScript, no framework and no build step |
| `engine/src/` | Editor, renderer, course model, AI, exporter, accessibility check |
| `engine/runtime/` | The player and LMS adapter that ship inside every exported package |
| `engine/mcp/` | The MCP server that lets Claude and other AI apps build and export courses |
| `app/` | The native macOS shell (SwiftUI and WKWebView) around the same engine |
| `demos/` | Sample courses to open and export |
| `examples/` | Course content and images for practicing a build from scratch |
| `tools/` | Command-line package builders, and `test-mcp.mjs` for the MCP server |
| `docs/` | Testing guides |

The canvas you edit, the preview, and the exported course all use the same renderer, so what you build is exactly what learners see. The MCP server loads the same engine files, so a course built from Claude matches one built in the app.

## Ideas to build

Mosaic is open so people can take it further. Some directions that would make it better:

- Change a slide's layout after you create it
- Grade quizzes in Preview, not only in the exported player
- Video elements, a media library, and master slides
- A course that interviews the learner first and adapts
- A built-in report that reads the LRS and shows which objectives learners miss
- cmi5 export
- Windows and Linux desktop shells around the same engine

Have an idea or found a bug? [Open an issue](https://github.com/toddkedwards/mosaic/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) to send a change.

## Support Mosaic

Mosaic is free and stays free. If it saves you time, you can [sponsor it on GitHub](https://github.com/sponsors/toddkedwards). Sponsorship pays for the Apple developer account that signs the Mac download.

## License

MIT. Use it, change it, build on it, sell what you make with it. See [LICENSE](LICENSE).

Mosaic was started by Todd K. Edwards, an instructional designer. It's part of [Pedagrade](https://pedagrade.com), made by Black Beacon Studios.
