import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectReport, reportReader } from "./index.ts";

test("sales demo is labeled synthetic and needs no credential", async () => {
  const reader = reportReader();
  assert.equal(reader.authenticated(undefined), true);
  assert.equal((await reader.read()).source, "synthetic");
});

test("actual report input requires authentication and private fields never reach the projection", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bellview-report-test-"));
  const path = join(directory, "report.json");
  try {
    assert.throws(() => reportReader(path), /strong dashboard password/);
    assert.throws(() => reportReader("report.json", "test-value-that-is-long-enough"), /absolute/);
    const password = "synthetic-password-for-test-only";
    const reader = reportReader(path, password);
    const auth = `Basic ${Buffer.from(`owner:${password}`).toString("base64")}`;
    assert.equal(reader.authenticated(undefined), false);
    assert.equal(reader.authenticated("Basic bad-fixture"), false);
    assert.equal(reader.authenticated(auth), true);
    const sample = await reportReader().read();
    await writeFile(path, JSON.stringify({ ...sample, source: "actual", transcript: "private",
      executive: { ...sample.executive, extra: "private" }, closers: [{ ...sample.executive, id: "demo-1", transcript: "private" }] }));
    const actual = await reader.read();
    assert.equal(actual.source, "actual");
    assert.equal(actual.closers.length, 1);
    assert.doesNotMatch(JSON.stringify(actual), /private|transcript/);
    assert.throws(() => projectReport({ ...actual, closers: [{ ...actual.executive, id: "unsafe id" }] }), /sales group/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
