import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { clipThread } from "../../src/core/formatter";
import { redactText } from "../../src/core/redact";
import { collapseLogs } from "../../src/core/logs";
import { DEFAULT_CLIP_OPTIONS } from "../../src/core/types";
import type { ClipFormat, ClipOptions, ExtractedThread, ThreadComment } from "../../src/core/types";

// All credential-looking strings below are fictional and assembled at runtime.
const gh = "gh" + "p_" + "FICTIONALmetadata0123456789abcdef";
const openai = "sk-" + "proj-" + "FICTIONALlabel0123456789abcdef";
const aws = "AK" + "IA" + "FICTIONAL1234567";
const slack = "xo" + "xb-" + "1234567890-FICTIONALpath";
const google = "AI" + "za" + "FICTIONALauthor0123456789abc";

function comment(partial: Partial<ThreadComment> & { id: string; author: string; body: string }): ThreadComment {
  return { isBot: false, createdAt: "2026-02-01T00:00:00Z", selected: true, ...partial };
}

function baseThread(): ExtractedThread {
  return {
    kind: "pr",
    url: "https://github.com/acme/demo/pull/9",
    repo: "acme/demo",
    number: 9,
    title: "Normal title",
    state: "open",
    author: "alice",
    createdAt: "2026-01-01T00:00:00Z",
    labels: ["bug"],
    body: "Plain description.",
    comments: [comment({ id: "c1", author: "bob", body: "Plain comment." })],
  };
}

const opts = (format: ClipFormat, extra: Partial<ClipOptions> = {}): ClipOptions => ({
  ...DEFAULT_CLIP_OPTIONS,
  format,
  tokenBudget: null,
  ...extra,
});

function parseXml(xml: string): Document {
  const dom = new JSDOM("");
  return new dom.window.DOMParser().parseFromString(xml, "application/xml");
}

function xmlErrors(xml: string): number {
  return parseXml(xml).getElementsByTagName("parsererror").length;
}

describe("metadata redaction in exports", () => {
  for (const format of ["markdown", "xml"] as const) {
    it("redacts fictional secrets in title, labels, URL, repo, author, file paths (" + format + ")", () => {
      const t = baseThread();
      t.title = "Leak in title " + gh;
      t.url = "https://github.com/acme/demo/pull/9?token=" + slack;
      t.repo = "acme/" + aws;
      t.author = "alice-" + google;
      t.labels = ["bug", "key-" + openai];
      t.comments = [
        comment({
          id: "c1",
          author: "bob-" + gh,
          body: "review",
          isReviewComment: true,
          filePath: "src/" + slack + "/config.ts",
        }),
      ];
      t.diffFiles = [{ path: "config/" + openai + ".env", additions: 1, deletions: 0, patch: "+ok" }];
      const result = clipThread(t, opts(format));
      for (const secret of [gh, slack, aws, google, openai]) {
        expect(result.output, secret).not.toContain(secret);
      }
      const total = result.redactions.reduce((sum, f) => sum + f.count, 0);
      // title, url, repo, author, label, comment author, comment file path, diff path
      expect(total).toBeGreaterThanOrEqual(8);
      if (format === "xml") expect(xmlErrors(result.output)).toBe(0);
    });
  }

  it("does not redact metadata when redaction is disabled", () => {
    const t = baseThread();
    t.title = "Leak " + gh;
    const result = clipThread(t, opts("markdown", { redactSecrets: false }));
    expect(result.output).toContain(gh);
    expect(result.redactions).toEqual([]);
  });
});

describe("database URI passwords and bearer casing", () => {
  it("redacts only the password when username and password are identical", () => {
    const pg = "postgres://demo_user:demo_user@db.internal:5432/app";
    const mongo = "mongodb+srv://same:same@cluster.example.com/db";
    expect(redactText(pg).text).toBe("postgres://demo_user:[REDACTED_DB_PASSWORD_1]@db.internal:5432/app");
    expect(redactText(mongo).text).toBe("mongodb+srv://same:[REDACTED_DB_PASSWORD_1]@cluster.example.com/db");
  });

  it("redacts passwords with special and URL-encoded characters", () => {
    const encoded = "postgres://app:p%40ss%3Aw%2Frd@db.internal:5432/app";
    const special = "mysql://app:p!ss$w0rd*#x@db.internal/app";
    expect(redactText(encoded).text).toBe("postgres://app:[REDACTED_DB_PASSWORD_1]@db.internal:5432/app");
    expect(redactText(special).text).toBe("mysql://app:[REDACTED_DB_PASSWORD_1]@db.internal/app");
  });

  it("still redacts a normal password when the username differs", () => {
    const { text } = redactText("redis://cacheuser:anotherSecret1@cache.internal:6379/0");
    expect(text).toBe("redis://cacheuser:[REDACTED_DB_PASSWORD_1]@cache.internal:6379/0");
  });

  it("recognises bearer tokens regardless of case", () => {
    const token = "abcdEFGHijklMNOP1234";
    for (const word of ["bearer", "Bearer", "BEARER", "BeArEr"]) {
      const { text } = redactText("Authorization: " + word + " " + token);
      expect(text, word).not.toContain(token);
      expect(text, word).toContain("[REDACTED_BEARER_TOKEN_1]");
      expect(redactText(word + " " + token).text, word).not.toContain(token);
    }
  });
});

describe("redaction runs before collapsing and trimming", () => {
  const pem = [
    "-----BEGIN " + "PRIVATE " + "KEY-----",
    "FICTIONALkeymaterialAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    "FICTIONALkeymaterialBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
    "FICTIONALkeymaterialCCCCCCCCCCCCCCCCCCCCCCCCCCCC",
    "-----END " + "PRIVATE " + "KEY-----",
  ].join("\n");

  function longLogWithPem(): string {
    const lines = ["```", "$ npm run ci"];
    for (let i = 0; i < 20; i++) lines.push("2026-01-01T00:00:" + String(i).padStart(2, "0") + " info step " + i);
    lines.push(...pem.split("\n"));
    for (let i = 20; i < 60; i++) lines.push("2026-01-01T00:01:" + String(i).padStart(2, "0") + " info step " + i);
    lines.push("```");
    return lines.join("\n");
  }

  it("the log collapser would alter the PEM block if it ran first", () => {
    const collapsed = collapseLogs(longLogWithPem());
    expect(collapsed).not.toBe(longLogWithPem());
    expect(collapsed).not.toContain("-----END " + "PRIVATE KEY-----");
  });

  for (const format of ["markdown", "xml"] as const) {
    it("redacts a multi-line PEM inside a long CI log before collapsing (" + format + ")", () => {
      const t = baseThread();
      t.body = "Failure log:\n\n" + longLogWithPem();
      const result = clipThread(t, opts(format, { collapseLogs: true, tokenBudget: null }));
      expect(result.output).not.toContain("FICTIONALkeymaterial");
      expect(result.output).not.toContain("PRIVATE KEY-----");
      // The placeholder may itself be inside the collapsed middle of the log;
      // the redaction summary proves the PEM block was recognised in full first.
      expect(result.redactions.find((f) => f.kind === "PRIVATE_KEY")?.count).toBe(1);
    });

    it("redacts a multi-line PEM in a comment before a tight budget trim (" + format + ")", () => {
      const t = baseThread();
      t.comments = [
        comment({ id: "c1", author: "bob", body: "key dump:\n" + pem + "\n" + "trailing detail ".repeat(300) }),
      ];
      const result = clipThread(t, opts(format, { tokenBudget: 200 }));
      expect(result.output).not.toContain("FICTIONALkeymaterial");
      expect(result.output).not.toContain("-----BEGIN " + "PRIVATE KEY-----");
    });
  }
});

describe("XML stays well-formed under any budget", () => {
  function hugeThread(): ExtractedThread {
    const t = baseThread();
    t.title = "Title with <tags> & \"quotes\" 'apostrophes' " + "long ".repeat(80);
    t.body = "Body <xml> & stuff ]]> text 'q' \"d\" ".repeat(400);
    t.labels = ["a&b", "<c>"];
    t.comments = [];
    for (let i = 1; i <= 10; i++) {
      t.comments.push(
        comment({
          id: "c" + i,
          author: "user" + i,
          body: ("comment " + i + " <b>&</b> ]]> ").repeat(60),
          ...(i % 2 ? { filePath: "src/a&b<" + i + ">.ts", isReviewComment: true } : {}),
        }),
      );
    }
    t.diffFiles = [{ path: "src/<x>&y.ts", additions: 2, deletions: 1, patch: "+ <a> & </a>" }];
    return t;
  }

  for (const budget of [1, 10, 50, 200, 1000, 4000, 8000]) {
    it("produces parseable XML at budget " + budget, () => {
      const result = clipThread(hugeThread(), opts("xml", { tokenBudget: budget }));
      expect(xmlErrors(result.output), result.output).toBe(0);
      const doc = parseXml(result.output);
      expect(doc.documentElement.tagName).toBe("github_thread");
      expect(doc.getElementsByTagName("title").length).toBe(1);
      expect(doc.getElementsByTagName("body").length).toBe(1);
      expect(result.output.trimEnd().endsWith("</github_thread>")).toBe(true);
    });
  }

  it("meets reasonable budgets while staying well-formed", () => {
    for (const budget of [1000, 4000]) {
      const result = clipThread(hugeThread(), opts("xml", { tokenBudget: budget }));
      expect(result.estimatedTokens).toBeLessThanOrEqual(budget);
      expect(xmlErrors(result.output)).toBe(0);
    }
  });

  it("escapes special characters in attributes and text", () => {
    const t = baseThread();
    t.repo = "acme/a&b\"c'd";
    t.comments = [comment({ id: 'c"1', author: "o'reilly & co", body: "]]>" })];
    const result = clipThread(t, opts("xml"));
    expect(xmlErrors(result.output)).toBe(0);
    const doc = parseXml(result.output);
    expect(doc.documentElement.getAttribute("repo")).toBe("acme/a&b\"c'd");
    expect(doc.getElementsByTagName("comment")[0]!.getAttribute("author")).toBe("o'reilly & co");
  });
});
