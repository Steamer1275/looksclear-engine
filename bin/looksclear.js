#!/usr/bin/env node
// Committed launcher for the `looksclear` command. npm reads and checks the `bin` paths in package.json
// before it runs the `prepack` build, so the bin target has to exist in a clean checkout. The CLI itself
// is built to dist/cli.js and runs when imported.
import "../dist/cli.js";
