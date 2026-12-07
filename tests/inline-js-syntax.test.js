// Syntax regression test for every executable inline script in the customer website.
// Run from the repository root: node --test tests/inline-js-syntax.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi)];

test("all executable inline scripts in index.html parse successfully", () => {
  const failures = [];
  for (const [index, match] of scripts.entries()) {
    const attrs = match[1] || "";
    const source = match[2] || "";
    if (/\\bsrc\\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\\btype\\s*=\\s*["']([^"']+)["']/i) || [])[1] || "";
    if (type && !/^(text|application)\\/(javascript|ecmascript)$/i.test(type)) continue;
    if (!source.trim()) continue;
    try {
      new vm.Script(source, { filename: "index.html:inline-script-" + index });
    } catch (error) {
      failures.push({ index, id: (attrs.match(/\\bid\\s*=\\s*["']([^"']+)["']/i) || [])[1] || "", message: error.message });
    }
  }
  assert.deepEqual(failures, [], "Inline JavaScript syntax errors: " + JSON.stringify(failures));
});
