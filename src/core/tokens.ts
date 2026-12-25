/**
 * Zero-dependency heuristic token estimator.
 *
 * - CJK characters (Han, Kana, Hangul): ~1.5 characters per token
 * - ASCII prose letters/digits: ~4 characters per token
 * - Code-like text and punctuation: ~3.2 characters per token
 *
 * The estimate is intentionally slightly conservative (rounded up) so a
 * budget trim is unlikely to overshoot a model's context window.
 */

const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let alnum = 0;
  let punct = 0;
  let other = 0;

  for (const ch of text) {
    if (CJK_RE.test(ch)) {
      cjk++;
    } else if (/[A-Za-z0-9]/.test(ch)) {
      alnum++;
    } else if (/\s/.test(ch)) {
      // whitespace is mostly absorbed into neighbouring tokens
    } else if (/\p{P}|\p{S}/u.test(ch)) {
      punct++;
    } else {
      other++;
    }
  }

  const denom = alnum + punct;
  const punctRatio = denom === 0 ? 0 : punct / denom;
  const codeSignals = (text.match(/[{}();=<>[\]|&]/g) ?? []).length;
  const codeLike = punctRatio > 0.12 || codeSignals >= 6;
  const alnumPerToken = codeLike ? 3.2 : 4;

  const tokens = cjk / 1.5 + alnum / alnumPerToken + punct / 3.2 + other / 3.2;
  if (tokens <= 0) return 0;
  return Math.max(1, Math.ceil(tokens));
}
