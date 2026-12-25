import { describe, expect, it } from "vitest";
import { redactText, redactThread } from "../../src/core/redact";
import type { ExtractedThread } from "../../src/core/types";

const openai = "sk-" + "proj-" + "abcdefghijklmnopqrstuvwxyz1234";
const anthropic = "sk-" + "ant-" + "api03-abcdefghijklmnopqrstuvwxyz";
const gh = "gh" + "p_" + "abcdefghijklmnopqrstuvwxyz123456";
const gho = "gh" + "o_" + "abcdefghijklmnopqrstuvwxyz123456";
const pat = "github_" + "pat_" + "11ABCDEFG0abcdefghijklmnopqrstuvwxyz";
const google = "AI" + "za" + "SyAabcdefghijklmnopqrstuvwxyz123";
const xai = "xa" + "i-" + "abcdefghijklmnopqrstuvwxyz1234";
const aws = "AK" + "IA" + "IOSFODNN7EXAMPLE";
const slack = "xo" + "xb-" + "1234567890-abcdefghij";
const jwt = "ey" + "JhbGciOiJIUzI1NiJ9." + "eyJzdWIiOiIxMjM0NTY3ODkwIn0." + "dozjgNryP4J3jVmNHl0w5N";

describe("secret redaction", () => {
  it("redacts common credential shapes with stable placeholders", () => {
    const input = [
      "openai " + openai,
      "anthropic " + anthropic,
      "github " + gh,
      "oauth " + gho,
      "pat " + pat,
      "google " + google,
      "xai " + xai,
      "aws " + aws,
      "slack " + slack,
      "jwt " + jwt,
    ].join("\n");
    const { text, findings } = redactText(input);
    expect(text).not.toContain(openai);
    expect(text).not.toContain(anthropic);
    expect(text).not.toContain(gh);
    expect(text).not.toContain(google);
    expect(text).not.toContain(xai);
    expect(text).not.toContain(aws);
    expect(text).not.toContain(slack);
    expect(text).not.toContain(jwt);
    expect(text).toContain("[REDACTED_OPENAI_KEY_1]");
    expect(text).toContain("[REDACTED_ANTHROPIC_KEY_1]");
    expect(text).toContain("[REDACTED_GITHUB_TOKEN_1]");
    expect(text).toContain("[REDACTED_GOOGLE_API_KEY_1]");
    expect(text).toContain("[REDACTED_XAI_KEY_1]");
    expect(text).toContain("[REDACTED_AWS_ACCESS_KEY_1]");
    expect(text).toContain("[REDACTED_SLACK_TOKEN_1]");
    expect(text).toContain("[REDACTED_JWT_1]");
    expect(findings.length).toBeGreaterThanOrEqual(8);
  });

  it("redacts bearer tokens, database passwords, and env assignments", () => {
    const bearer = "Bearer " + "abcdEFGHijklMNOP1234";
    const db = "postgres://app:" + "s3cretPass" + "@db.internal:5432/app";
    const env = "API_KEY=" + "super-secret-value";
    const { text } = redactText([bearer, db, env, "PASSWORD=hunter2hunter2"].join("\n"));
    expect(text).not.toContain("abcdEFGHijklMNOP1234");
    expect(text).not.toContain("s3cretPass");
    expect(text).toContain("postgres://app:");
    expect(text).toContain("@db.internal:5432/app");
    expect(text).toContain("[REDACTED_BEARER_TOKEN_1]");
    expect(text).toContain("[REDACTED_DB_PASSWORD_1]");
    expect(text).toContain("API_KEY=[REDACTED_ENV_SECRET_1]");
    expect(text).not.toContain("hunter2hunter2");
  });

  it("is deterministic for the same secret and numbers distinct secrets", () => {
    const a = "sk-" + "aaaaaaaaaaaaaaaaaaaaaaaa";
    const b = "sk-" + "bbbbbbbbbbbbbbbbbbbbbbbb";
    const { text } = redactText([a, b, a].join(" "));
    expect(text).toBe("[REDACTED_OPENAI_KEY_1] [REDACTED_OPENAI_KEY_2] [REDACTED_OPENAI_KEY_1]");
  });

  it("does not flag ordinary code, prose, or URLs", () => {
    const samples = [
      "See https://github.com/4orky/issueclip/issues/12 for details.",
      "const task = 'sk-short';",
      "Visit https://example.com/docs?q=token",
      "function passwordPolicy() { return true; }",
      "Authorization is required for this endpoint.",
      "postgres://localhost:5432/app",
      "API_KEY=$API_KEY",
      "TOKEN=changeme",
    ];
    for (const s of samples) {
      const { text, findings } = redactText(s);
      expect(text, s).toBe(s);
      expect(findings, s).toEqual([]);
    }
  });

  it("does not mutate the original thread", () => {
    const thread: ExtractedThread = {
      kind: "issue",
      url: "https://github.com/acme/demo/issues/1",
      repo: "acme/demo",
      number: 1,
      title: "leak " + openai,
      state: "open",
      author: "alice",
      createdAt: "2026-01-01T00:00:00Z",
      labels: [],
      body: "key " + gh,
      comments: [
        {
          id: "c1",
          author: "bob",
          isBot: false,
          createdAt: "2026-01-02T00:00:00Z",
          body: "again " + openai,
          selected: true,
        },
      ],
    };
    const snapshot = structuredClone(thread);
    const { thread: redacted, findings } = redactThread(thread);
    expect(thread).toEqual(snapshot);
    expect(redacted.title).toContain("[REDACTED_OPENAI_KEY_1]");
    expect(redacted.comments[0]!.body).toContain("[REDACTED_OPENAI_KEY_1]");
    expect(redacted.body).toContain("[REDACTED_GITHUB_TOKEN_1]");
    expect(findings.find((f) => f.kind === "OPENAI_KEY")?.count).toBe(2);
  });
});
