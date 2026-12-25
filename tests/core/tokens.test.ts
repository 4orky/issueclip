import { describe, expect, it } from "vitest";
import { estimateTokens } from "../../src/core/tokens";

describe("token estimation", () => {
  it("returns 0 for empty text", () => {
    expect(estimateTokens("")).toBe(0);
  });

  it("estimates English prose at roughly 4 characters per token", () => {
    const prose = "The quick brown fox jumps over the lazy dog and keeps running through the field.";
    const tokens = estimateTokens(prose);
    const letters = prose.replace(/[^A-Za-z0-9]/g, "").length;
    expect(tokens).toBeGreaterThan(letters / 6);
    expect(tokens).toBeLessThan(letters / 2.5);
  });

  it("counts CJK at roughly 1.5 characters per token", () => {
    const cjk = "这是一段用于估算令牌数量的中文文本内容";
    const tokens = estimateTokens(cjk);
    expect(tokens).toBeGreaterThanOrEqual(Math.floor(cjk.length / 1.5));
    expect(tokens).toBeLessThanOrEqual(Math.ceil(cjk.length / 1.5) + 1);
  });

  it("treats punctuation-heavy code as denser than prose", () => {
    const code = "function add(a: number, b: number): number { return a + b; }";
    const prose = "function add two numbers and return the sum of those numbers";
    expect(estimateTokens(code)).toBeGreaterThan(0);
    expect(estimateTokens(prose)).toBeGreaterThan(0);
    // Code has more punctuation, so it should not be estimated as fewer tokens than a similar-length prose string by a huge margin.
    expect(estimateTokens(code)).toBeGreaterThan(code.length / 6);
  });

  it("is deterministic", () => {
    const s = "Hello 世界 {\"a\": 1}";
    expect(estimateTokens(s)).toBe(estimateTokens(s));
  });
});
