// RED first. scripts/build-export.sh makes the friend's copy: tracked files only, the maintainer's records left
// out, a redaction scan that fails closed (and deletes the output) on anything personal, and a fresh git history.
// Leak strings are assembled at runtime so this file itself passes the scan when the real repo is exported.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, copyFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scanText } from "../redaction-scan.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const AT = "@";
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture" + AT + "example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });

function fixture(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "export-src-"));
  const files = {
    "README.md": "A voice ops console. Contact: noreply" + AT + "example.com. Test line +1 512 555 0101.\n",
    "app/src/App.tsx": "export default () => null;\n",
    "audit/notes.md": "private record, mentions someone" + AT + "realmail.dev\n",
    "bellview/knowledge/product.md": "business" + AT + "realmail.dev",
    "docs/decisions.md": "owner decisions\n", "docs/OWNER-CHECKLIST.md": "x\n", "docs/skills-log.md": "x\n",
    "docs/ai-studio/research-2026-11.md": "x\n", "docs/ai-studio/BRIEF.md": "brief\n",
    "agent-team-kit/maintainer/notes.md": "x\n", "agent-team-kit/README.md": "kit\n",
    ".github/CODEOWNERS": "* owner\n", "metadata.json": "{}\n",
    ...extra,
  };
  for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); }
  for (const rel of ["scripts/build-export.sh", "tools/redaction-scan.mjs"]) { mkdirSync(dirname(join(root, rel)), { recursive: true }); copyFileSync(join(REPO, rel), join(root, rel)); }
  git(root, "init", "-q"); git(root, "add", "-A"); git(root, "commit", "-q", "-m", "fixture");
  writeFileSync(join(root, "untracked.txt"), "not in git\n");
  return root;
}
function exportTo(root, denylist = "") {
  const deny = join(mkdtempSync(join(tmpdir(), "deny-")), "denylist.txt");
  writeFileSync(deny, denylist);
  const out = join(mkdtempSync(join(tmpdir(), "export-out-")), "x");
  const r = spawnSync("bash", [join(root, "scripts/build-export.sh"), out], { cwd: root, encoding: "utf8", env: { ...process.env, EXPORT_DENYLIST: deny } });
  return { ...r, out };
}

test("a clean tree exports tracked files only, without the maintainer's records, with a fresh neutral history", () => {
  const r = exportTo(fixture());
  assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const kept of ["README.md", "app/src/App.tsx", "docs/ai-studio/BRIEF.md", "agent-team-kit/README.md", "tools/redaction-scan.mjs"]) assert.ok(existsSync(join(r.out, kept)), kept);
  for (const gone of ["untracked.txt", "audit", "bellview", "docs/decisions.md", "docs/OWNER-CHECKLIST.md", "docs/skills-log.md",
    "docs/ai-studio/research-2026-11.md", "agent-team-kit/maintainer", ".github/CODEOWNERS", "metadata.json"]) assert.ok(!existsSync(join(r.out, gone)), gone);
  const log = spawnSync("git", ["-C", r.out, "log", "--format=%an <%ae>"], { encoding: "utf8" }).stdout.trim().split("\n");
  assert.deepEqual(log, ["Export <export" + AT + "example.com>"]);
});

test("a planted email fails the export and leaves no output behind", () => {
  const r = exportTo(fixture({ "app/server/x.ts": "// ask jane.doe" + AT + "gmail.com\n" }));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /email/);
  assert.ok(!existsSync(r.out));
});

test("a denylisted private term fails the export, and the denylist itself is never exported", () => {
  const r = exportTo(fixture({ "docs/ai-studio/BRIEF.md": "Built for Zanzibarco.\n" }), "# private terms\ni:zanzibarco\n");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /denylist/);
  assert.ok(!existsSync(r.out));
});

test("lockfiles may name public package repos, but every other rule still applies to them", () => {
  const url = '"url": "git+https://github' + '.com/vitejs/vite.git"';
  assert.equal(exportTo(fixture({ "app/package-lock.json": url + "\n" })).status, 0);
  const r = exportTo(fixture({ "app/package-lock.json": url + ' "author": "jane.doe' + AT + 'gmail.com"\n' }));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /email/);
});

test("generic patterns: home paths, repo URLs, real-looking phones and tokens hit; fictional 555-01xx numbers don't", () => {
  const hits = (line) => scanText(line, []).map((h) => h.label);
  assert.ok(hits("see /" + "Users/someone/dev/x").length);
  assert.ok(hits("clone https://github" + ".com/someone/private-repo").length);
  assert.ok(hits("call +1 512 " + "867 5309").length);
  assert.ok(hits("token ghp_" + "a".repeat(36)).length);
  assert.ok(hits("-----BEGIN OPENSSH " + "PRIVATE KEY-----").length);
  assert.deepEqual(hits("test number +1 512 555 0101 or (512) 555-0199"), []);
  assert.deepEqual(hits("format example +15551234567 (area code 555 is not a real NANP area code)"), []);
  assert.deepEqual(hits("{{github.com/org/repo@sha}} or github.com/your-org/your-repo"), []);
  assert.deepEqual(hits("Co-Authored-By: Claude <noreply" + AT + "anthropic.com>"), []);
});
