# Contributing to Mosaic

Thanks for helping. Instructional designers and developers are both welcome: a clear bug report or a better sample course helps as much as code.

## Report a bug or suggest an idea

[Open an issue](https://github.com/toddkedwards/mosaic/issues). For a bug, say what you did, what you expected, and what happened. Attach the `.mosaic` file if you can.

## Send a change

1. Fork the repo and make a branch.
2. Run the editor in a browser (`cd engine && python3 -m http.server 8000`) and try your change.
3. If you touched export or the player, build packages from the demos and open them in an LMS or a SCORM test tool:
   `node tools/build-packages.mjs demos/phishing-awareness-claude.mosaic out/`
4. Open a pull request that says what changed and why.

## House style

- The engine is plain JavaScript with no framework and no build step. Please keep it that way, so anyone can open a file and follow it.
- Editor, preview and exported player share one renderer. A change that looks right in the editor should look the same in an exported course.
- Interface text is short and plain, written for instructional designers, not developers.
- Never send course content anywhere without the author choosing to.

By contributing, you agree your contribution is released under the MIT License.
