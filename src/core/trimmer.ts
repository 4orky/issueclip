import type { ClipOptions, ExtractedThread, ThreadComment } from "./types";
import { estimateTokens } from "./tokens";

export type ClipItem =
  | { type: "comment"; comment: ThreadComment }
  | { type: "omitted"; count: number; marker: string };

export function omissionMarker(count: number, budget: number): string {
  const noun = count === 1 ? "comment" : "comments";
  return `[... ${count} earlier ${noun} omitted to fit ${budget} token budget ...]`;
}

const MAINTAINER_ROLES = new Set(["owner", "member", "collaborator", "maintainer", "admin"]);

function isMaintainer(comment: ThreadComment): boolean {
  if (!comment.authorRole) return false;
  return MAINTAINER_ROLES.has(comment.authorRole.trim().toLowerCase());
}

/**
 * Lower score = dropped earlier.
 * Middle, low-signal comments score lowest. Newest comments and
 * author/maintainer comments score highest and are kept longest.
 */
export function keepScore(
  comment: ThreadComment,
  index: number,
  total: number,
  threadAuthor: string,
): number {
  const mid = (total - 1) / 2;
  const span = Math.max(1, mid);
  const distFromMiddle = Math.abs(index - mid) / span; // 0 at middle, 1 at ends
  let score = distFromMiddle;
  const newestCount = Math.max(1, Math.ceil(total * 0.25));
  if (index >= total - newestCount) score += 5;
  if (comment.author.toLowerCase() === threadAuthor.toLowerCase()) score += 6;
  if (isMaintainer(comment)) score += 5;
  if (comment.isBot) score -= 1;
  return score;
}

function itemsFromKept(comments: ThreadComment[], kept: Set<string>, budget: number | null): ClipItem[] {
  const items: ClipItem[] = [];
  let omitted = 0;
  const flush = () => {
    if (omitted > 0 && budget !== null) {
      items.push({ type: "omitted", count: omitted, marker: omissionMarker(omitted, budget) });
    }
    omitted = 0;
  };
  for (const c of comments) {
    if (kept.has(c.id)) {
      flush();
      items.push({ type: "comment", comment: c });
    } else {
      omitted += 1;
    }
  }
  flush();
  return items;
}

function truncateText(text: string, keepChars: number, budget: number): string {
  if (keepChars >= text.length) return text;
  const slice = text.slice(0, Math.max(0, keepChars)).replace(/\s+$/, "");
  return `${slice}\n\n[... truncated to fit ${budget} token budget ...]`;
}

/** Largest prefix of `text` such that `render(truncated)` fits the budget. */
function shrinkText(
  text: string,
  budget: number,
  render: (truncated: string) => string,
): { text: string; output: string } {
  let lo = 0;
  let hi = text.length;
  let bestText = truncateText(text, 0, budget);
  let bestOut = render(bestText);
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidateText = truncateText(text, mid, budget);
    const candidateOut = render(candidateText);
    if (estimateTokens(candidateOut) <= budget) {
      bestText = candidateText;
      bestOut = candidateOut;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { text: bestText, output: bestOut };
}

export interface FitResult {
  output: string;
  rawTokens: number;
  trimmed: boolean;
  keptCommentCount: number;
  droppedCommentCount: number;
}

export function fitToBudget(
  thread: ExtractedThread,
  commentsIn: ThreadComment[],
  options: ClipOptions,
  format: (thread: ExtractedThread, items: ClipItem[]) => string,
): FitResult {
  const budget = options.tokenBudget;
  let comments = commentsIn.map((c) => ({ ...c }));
  const allKept = new Set(comments.map((c) => c.id));
  const fullOutput = format(thread, itemsFromKept(comments, allKept, budget));
  const rawTokens = estimateTokens(fullOutput);

  if (budget === null || budget <= 0 || rawTokens <= budget) {
    return {
      output: fullOutput,
      rawTokens,
      trimmed: false,
      keptCommentCount: comments.length,
      droppedCommentCount: 0,
    };
  }

  const kept = new Set(allKept);
  const dropOrder = comments
    .map((comment, index) => ({
      id: comment.id,
      index,
      score: keepScore(comment, index, comments.length, thread.author),
    }))
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const mid = (comments.length - 1) / 2;
      // Tie: drop the one closer to the middle first.
      const da = Math.abs(a.index - mid);
      const db = Math.abs(b.index - mid);
      if (da !== db) return da - db;
      return a.index - b.index;
    });

  let working: ExtractedThread = { ...thread };
  const render = () => format(working, itemsFromKept(comments, kept, budget));
  let output = fullOutput;

  for (const candidate of dropOrder) {
    if (estimateTokens(output) <= budget) break;
    kept.delete(candidate.id);
    output = render();
  }

  let trimmed = kept.size !== comments.length;

  if (estimateTokens(output) > budget && working.diffFiles?.some((f) => f.patch)) {
    working = {
      ...working,
      diffFiles: working.diffFiles!.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
      })),
    };
    output = render();
    trimmed = true;
  }

  if (estimateTokens(output) > budget && working.diffFiles && working.diffFiles.length > 0) {
    working = { ...working, diffFiles: [] };
    output = render();
    trimmed = true;
  }

  if (estimateTokens(output) > budget) {
    const keptComments = comments
      .filter((c) => kept.has(c.id))
      .sort((a, b) => b.body.length - a.body.length);
    for (const target of keptComments) {
      if (estimateTokens(output) <= budget) break;
      const shrunk = shrinkText(target.body, budget, (nextBody) => {
        const nextComments = comments.map((c) => (c.id === target.id ? { ...c, body: nextBody } : c));
        return format(working, itemsFromKept(nextComments, kept, budget));
      });
      comments = comments.map((c) => (c.id === target.id ? { ...c, body: shrunk.text } : c));
      output = shrunk.output;
      trimmed = true;
    }
  }

  if (estimateTokens(output) > budget) {
    const shrunk = shrinkText(working.body, budget, (nextBody) =>
      format({ ...working, body: nextBody }, itemsFromKept(comments, kept, budget)),
    );
    working = { ...working, body: shrunk.text };
    output = shrunk.output;
    trimmed = true;
  }

  if (estimateTokens(output) > budget && options.format === "xml") {
    // XML must stay well-formed under any budget, so never slice the serialized
    // string. Reduce the structure instead: drop remaining comments, then shrink
    // metadata fields and the title inside their elements. If even the minimal
    // document exceeds the budget, return it intact (it may exceed the budget).
    if (kept.size > 0) {
      kept.clear();
      output = render();
      trimmed = true;
    }
    const shrinkField = (field: "url" | "repo" | "state" | "author" | "createdAt" | "title") => {
      if (estimateTokens(output) <= budget) return;
      const current = working[field];
      if (!current) return;
      const shrunk = shrinkText(current, budget, (next) =>
        format({ ...working, [field]: next }, itemsFromKept(comments, kept, budget)),
      );
      working = { ...working, [field]: shrunk.text };
      output = shrunk.output;
      trimmed = true;
    };
    if (estimateTokens(output) > budget && working.labels.length > 0) {
      working = { ...working, labels: [] };
      output = render();
      trimmed = true;
    }
    for (const field of ["createdAt", "url", "state", "author", "repo", "title"] as const) shrinkField(field);
    if (estimateTokens(output) > budget && working.body) {
      working = { ...working, body: "" };
      output = render();
      trimmed = true;
    }
  } else if (estimateTokens(output) > budget) {
    const shrunk = shrinkText(output, budget, (next) => next);
    output = shrunk.output;
    trimmed = true;
  }

  return {
    output,
    rawTokens,
    trimmed,
    keptCommentCount: kept.size,
    droppedCommentCount: comments.length - kept.size,
  };
}
