import { describe, expect, it } from "vitest";
import { collapseLogs } from "../../src/core/logs";

function logLines(n: number, prefix = "2026-01-01T00:00:00Z info step"): string[] {
  return Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`);
}

describe("log collapsing", () => {
  it("collapses a long fenced CI log but keeps head, tail, and errors", () => {
    const lines = logLines(40);
    lines[20] = "2026-01-01T00:00:20Z ERROR build failed: missing module";
    const input = ["before", "```", ...lines, "```", "after"].join("\n");
    const out = collapseLogs(input);
    expect(out).toContain("log lines collapsed");
    expect(out).toContain(lines[0]!);
    expect(out).toContain(lines[39]!);
    expect(out).toContain("ERROR build failed: missing module");
    expect(out.split("\n").length).toBeLessThan(input.split("\n").length);
    expect(out).toContain("before");
    expect(out).toContain("after");
  });

  it("collapses long details blocks and keeps the summary", () => {
    const lines = logLines(36);
    const input = ["<details>", "<summary>CI log</summary>", ...lines, "</details>"].join("\n");
    const out = collapseLogs(input);
    expect(out).toContain("<summary>CI log</summary>");
    expect(out).toContain("log lines collapsed");
    expect(out.split("\n").length).toBeLessThan(lines.length);
  });

  it("compresses repeated log lines", () => {
    const input = ["intro", ...Array.from({ length: 8 }, () => "npm warn deprecated foo"), "done"].join("\n");
    const out = collapseLogs(input);
    expect(out).toContain("repeated");
    expect(out.split("\n").filter((l) => l === "npm warn deprecated foo").length).toBe(1);
  });

  it("leaves short ordinary text unchanged", () => {
    const input = "Steps to reproduce:\n1. open the page\n2. click save\nExpected: saved";
    expect(collapseLogs(input)).toBe(input);
  });
});
