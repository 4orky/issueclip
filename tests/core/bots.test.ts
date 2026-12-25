import { describe, expect, it } from "vitest";
import { isBotAuthor, isKnownBotLogin } from "../../src/core/bots";

describe("bot detection", () => {
  it("detects the [bot] suffix", () => {
    expect(isBotAuthor("dependabot[bot]")).toBe(true);
    expect(isBotAuthor("SomeRandom[bot]")).toBe(true);
  });

  it("detects known automation accounts without the suffix", () => {
    for (const name of [
      "dependabot",
      "renovate",
      "github-actions",
      "vercel",
      "netlify",
      "codecov",
      "sonarcloud",
      "stale",
      "claassistant",
      "mergify",
      "copilot",
    ]) {
      expect(isKnownBotLogin(name), name).toBe(true);
      expect(isBotAuthor(name), name).toBe(true);
    }
  });

  it("uses the DOM Bot badge", () => {
    expect(isBotAuthor("alice", true)).toBe(true);
  });

  it("does not flag ordinary users", () => {
    expect(isBotAuthor("alice")).toBe(false);
    expect(isBotAuthor("octocat")).toBe(false);
    expect(isBotAuthor("bottomley")).toBe(false);
    expect(isBotAuthor("")).toBe(false);
  });

  it("is case-insensitive and ignores a leading @", () => {
    expect(isBotAuthor("@Dependabot")).toBe(true);
    expect(isBotAuthor("GitHub-Actions[bot]")).toBe(true);
  });
});
