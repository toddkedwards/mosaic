# Use Mosaic from Claude (MCP)

Mosaic includes an MCP server, so Claude, or any AI app that supports MCP, can build, check, edit and export Mosaic courses for you.

You describe the course. The AI writes the content. Mosaic lays out every slide, runs the Course check (instructional design and accessibility), and exports the SCORM or xAPI package. Everything is a normal `.mosaic` file, so you can open it in the Mosaic app and keep editing by hand.

It needs [Node.js](https://nodejs.org) 18 or newer. It has no other dependencies, makes no network calls, and doesn't call any AI itself; it only reads and writes the `.mosaic` files you point it at.

## Connect it

The server is inside the Mosaic app:

```
/Applications/Mosaic.app/Contents/Resources/engine/mcp/server.mjs
```

If you work from the source code instead, it's `engine/mcp/server.mjs` in this repo.

**Claude Code**

```bash
claude mcp add mosaic -- node /Applications/Mosaic.app/Contents/Resources/engine/mcp/server.mjs
```

**Claude Desktop**: Settings → Developer → Edit Config, then add Mosaic to `claude_desktop_config.json` and restart Claude:

```json
{
  "mcpServers": {
    "mosaic": {
      "command": "node",
      "args": ["/Applications/Mosaic.app/Contents/Resources/engine/mcp/server.mjs"]
    }
  }
}
```

If Claude says it can't start the server, replace `"node"` with the full path that `which node` prints in Terminal (for example `/opt/homebrew/bin/node`).

**Other apps** (Cursor, VS Code, and others): add a stdio MCP server with the command `node` and the path above as its argument.

## Try it

> Build a 10-minute course for new retail staff on handling an upset customer at the returns desk. Save it to ~/Documents/Courses/returns-desk.mosaic. End with a practice conversation.

> Read ~/Documents/Courses/returns-desk.mosaic and fix everything the Course check flags.

> Make the quiz questions harder: real situations on the shop floor, not definitions. Keep each one linked to its objective.

> Export it for our LMS as SCORM 1.2.

## Tools

| Tool | What it does |
|---|---|
| `course_guide` | How to write a course spec: slide order, measurable objectives, application questions with feedback, a practice role-play, and the slide layouts. The AI reads this first. |
| `create_course` | Builds a new course from a spec and saves it. Returns the outline and the Course check. |
| `read_course` | The course as an outline: objectives, slides, text, questions, practice, with the ids needed for edits. |
| `check_course` | The Course check: untestable objectives, objectives nothing tests, questions with no feedback or a giveaway answer, missing alt text, low contrast, missing transcripts and more. |
| `edit_course` | Changes text, questions, feedback, objectives, practice and images; adds, moves and deletes slides. All the changes in one call are saved together, or none are. |
| `export_course` | SCORM 1.2, SCORM 2004, xAPI, or a plain web package, using the same exporter as the app. |

## Good to know

- **The AI writes content, Mosaic owns the layout.** The AI never places anything by coordinates, so courses look designed and stay editable.
- **Close the course in the app first.** The Mosaic app autosaves over the file, so close the course before Claude edits it, or reopen it afterwards.
- **One step of undo.** Every save keeps the previous version next to the course as `name.mosaic.bak`.
- **Nothing is overwritten by accident.** `create_course` refuses to replace an existing file unless it's asked to.
- **Images are placeholders.** Image layouts get a grey box with "Replace with an image"; swap in your own in the app.

## Test it

```bash
node tools/test-mcp.mjs
```

Starts the server, builds a course, edits it, checks it and exports all four package types into a temporary folder.
