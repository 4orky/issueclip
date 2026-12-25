import { describe, expect, it } from "vitest";
import { clipThread } from "../../src/core/formatter";
import { estimateTokens } from "../../src/core/tokens";
import type { ClipOptions, ExtractedThread, ThreadComment } from "../../src/core/types";
import { DEFAULT_CLIP_OPTIONS } from "../../src/core/types";

function comment(partial: Partial<ThreadComment> & { id: string; author: string; body: string }): ThreadComment {
  return {
    isBot: false,
    createdAt: "2026-02-01T00:00:00Z",
    selected: true,
    ...partial,
  };
}

function thread(comments: ThreadComment[]): ExtractedThread {
  return {
    kind: "issue",
    url: "https://github.com/acme/demo/issues/7",
    repo: "acme/demo",
    number: 7,
    title: "Crash when saving draft",
    state: "open",
    author: "alice",
    createdAt: "2026-01-01T00:00:00Z",
    labels: ["bug", "needs-triage"],
    body: "Saving a draft crashes the editor. Repro: open a file and press save.",
    comments,
  };
}

const base: ClipOptions = { ...DEFAULT_CLIP_OPTIONS, excludeBots: true, redactSecrets: true, collapseLogs: true };

describe("clip formatting", () => {
  it("renders markdown with metadata, body, and comments", () => {
    const t = thread([
      comment({ id: "c1", author: "bob", body: "I can reproduce this.", authorRole: "Contributor" }),
    ]);
    const result = clipThread(t, { ...base, format: "markdown", tokenBudget: null });
    expect(result.output).toContain("# Issue #7: Crash when saving draft");
    expect(result.output).toContain("Repository: acme/demo");
    expect(result.output).toContain("Labels: bug, needs-triage");
    expect(result.output).toContain("Saving a draft crashes");
    expect(result.output).toContain("@bob");
    expect(result.output).toContain("I can reproduce this.");
    expect(result.trimmed).toBe(false);
    expect(result.estimatedTokens).toBe(estimateTokens(result.output));
    expect(result.rawTokens).toBe(result.estimatedTokens);
  });

  it("renders XML rooted at github_thread", () => {
    const t = thread([comment({ id: "c1", author: "bob", body: "hello <world> & friends" })]);
    t.kind = "pr";
    const result = clipThread(t, { ...base, format: "xml", tokenBudget: null });
    expect(result.output.startsWith("<github_thread kind=\"pr\"")).toBe(true);
    expect(result.output).toContain("</github_thread>");
    expect(result.output).toContain("hello &lt;world&gt; &amp; friends");
    expect(result.output).toContain("<title>Crash when saving draft</title>");
  });

  it("filters bot comments and counts them", () => {
    const t = thread([
      comment({ id: "c1", author: "dependabot[bot]", body: "bump", isBot: true }),
      comment({ id: "c2", author: "bob", body: "human reply" }),
    ]);
    const result = clipThread(t, { ...base, tokenBudget: null });
    expect(result.botCommentsFiltered).toBe(1);
    expect(result.output).not.toContain("bump");
    expect(result.output).toContain("human reply");
    expect(result.keptCommentCount).toBe(1);
  });

  it("honors selectedCommentIds", () => {
    const t = thread([
      comment({ id: "c1", author: "bob", body: "keep me" }),
      comment({ id: "c2", author: "carol", body: "skip me" }),
    ]);
    const result = clipThread(t, { ...base, tokenBudget: null, selectedCommentIds: ["c1"] });
    expect(result.output).toContain("keep me");
    expect(result.output).not.toContain("skip me");
  });

  it("does not mutate the input thread", () => {
    const secret = "sk-" + "cccccccccccccccccccccccc";
    const t = thread([comment({ id: "c1", author: "bob", body: "token " + secret })]);
    const snap = structuredClone(t);
    clipThread(t, { ...base, tokenBudget: null });
    expect(t).toEqual(snap);
  });

  it("includes a diff summary for pull requests when requested", () => {
    const t = thread([]);
    t.kind = "pr";
    t.diffFiles = [{ path: "src/a.ts", additions: 3, deletions: 1 }];
    const result = clipThread(t, { ...base, tokenBudget: null, includeDiffSummary: true });
    expect(result.output).toContain("src/a.ts");
    expect(result.output).toContain("+3 / -1");
    const hidden = clipThread(t, { ...base, tokenBudget: null, includeDiffSummary: false });
    expect(hidden.output).not.toContain("src/a.ts");
  });
});

describe("budget trimming", () => {
  function manyComments(): ThreadComment[] {
    const list: ThreadComment[] = [];
    for (let i = 1; i <= 12; i++) {
      const author = i === 2 ? "alice" : i === 4 ? "maint" : `user${i}`;
      const role = i === 4 ? "Member" : "Contributor";
      list.push(
        comment({
          id: `c${i}`,
          author,
          authorRole: role,
          body: `Comment ${i}: ` + "detail ".repeat(40),
          createdAt: `2026-02-${String(i).padStart(2, "0")}T00:00:00Z`,
        }),
      );
    }
    return list;
  }

  it("fits under the budget, keeps the opening and newest comments, and reports drops", () => {
    const t = thread(manyComments());
    const budget = 700;
    const result = clipThread(t, { ...base, tokenBudget: budget, format: "markdown" });
    expect(result.estimatedTokens).toBeLessThanOrEqual(budget);
    expect(result.trimmed).toBe(true);
    expect(result.droppedCommentCount).toBeGreaterThan(0);
    expect(result.keptCommentCount + result.droppedCommentCount).toBe(12);
    expect(result.output).toContain("Crash when saving draft");
    expect(result.output).toContain("Saving a draft crashes");
    expect(result.output).toMatch(/omitted to fit 700 token budget/);
    // Newest comment should survive.
    expect(result.output).toContain("Comment 12:");
    expect(result.rawTokens).toBeGreaterThan(result.estimatedTokens);
  });

  it("preserves author and maintainer comments longer than middle low-signal ones", () => {
    const t = thread(manyComments());
    const result = clipThread(t, { ...base, tokenBudget: 900 });
    expect(result.output).toContain("Comment 2:");
    expect(result.output).toContain("Comment 4:");
    expect(result.droppedCommentCount).toBeGreaterThan(0);
  });

  it("truncates the opening body when it alone exceeds the budget", () => {
    const t = thread([]);
    t.body = "opening ".repeat(800);
    const result = clipThread(t, { ...base, tokenBudget: 120 });
    expect(result.estimatedTokens).toBeLessThanOrEqual(120);
    expect(result.trimmed).toBe(true);
    expect(result.output).toContain("Crash when saving draft");
    expect(result.output).toContain("truncated to fit 120 token budget");
  });

  it("does not trim when budget is null", () => {
    const t = thread(manyComments());
    const result = clipThread(t, { ...base, tokenBudget: null });
    expect(result.trimmed).toBe(false);
    expect(result.droppedCommentCount).toBe(0);
    expect(result.keptCommentCount).toBe(12);
  });
});
