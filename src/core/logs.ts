/**
 * Collapse noisy CI logs, long <details> blocks, and repeated log lines.
 * Pure string transform. Does not mutate inputs.
 */

export const LOG_LINE_THRESHOLD = 30;
const KEEP_HEAD = 8;
const KEEP_TAIL = 8;
const MAX_ERROR_LINES = 8;

const ERROR_LINE =
  /\b(error|errors|failed|failure|fail|exception|traceback|panic|fatal|assert(?:ion)?(?:error)?|npm err!|exit code [1-9])\b/i;

const LOG_LIKE =
  /^(\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}|\[?\d{2}:\d{2}:\d{2}|\[(?:info|warn|warning|error|debug|trace|notice)\]|##\[(?:error|warning|group|endgroup)\]|(?:info|warn|warning|error|debug)\b|npm (?:err!|warn|info)|\s*at\s+\S+|\s*File \"|Caused by:|\s*\^+$|\s*[-=]{3,}|\s*(?:PASS|FAIL|RUNS)\b|>\s|\$\s))/i;

function isErrorLine(line: string): boolean {
  return ERROR_LINE.test(line);
}

function isLogLike(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (LOG_LIKE.test(line)) return true;
  // Stack frames and common CI prefixes.
  if (/^\s*at\s+/.test(line)) return true;
  if (/^(?:\d+\s*\|)/.test(t)) return true;
  return false;
}

function collapseRepeated(lines: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    let j = i + 1;
    while (j < lines.length && lines[j] === lines[i]) j++;
    const run = j - i;
    out.push(lines[i]!);
    if (run >= 4) {
      out.push(`[... repeated ${run - 1} more times ...]`);
    } else {
      for (let k = i + 1; k < j; k++) out.push(lines[k]!);
    }
    i = j;
  }
  return out;
}

function collapseLongLines(lines: string[]): string[] {
  const compacted = collapseRepeated(lines);
  if (compacted.length <= LOG_LINE_THRESHOLD) return compacted;

  const head = compacted.slice(0, KEEP_HEAD);
  const tail = compacted.slice(-KEEP_TAIL);
  const middle = compacted.slice(KEEP_HEAD, compacted.length - KEEP_TAIL);
  const errors: string[] = [];
  for (const line of middle) {
    if (isErrorLine(line) && !errors.includes(line)) {
      errors.push(line);
      if (errors.length >= MAX_ERROR_LINES) break;
    }
  }
  const omitted = middle.length - errors.length;
  const marker = `[... ${Math.max(0, omitted)} log lines collapsed ...]`;
  const result = [...head, marker];
  if (errors.length > 0) {
    result.push("[error summary]");
    result.push(...errors);
  }
  result.push(...tail);
  return result;
}

function looksLikeLogBlock(lines: string[]): boolean {
  if (lines.length <= LOG_LINE_THRESHOLD) {
    // Still compress heavy repetition even in shorter blocks.
    return lines.length >= 4;
  }
  let logish = 0;
  let nonempty = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    nonempty++;
    if (isLogLike(line) || isErrorLine(line)) logish++;
  }
  if (nonempty === 0) return false;
  // Long blocks that are mostly log-like, or very long pasted output.
  return logish / nonempty >= 0.25 || lines.length > LOG_LINE_THRESHOLD * 2;
}

function collapsePlainLogRuns(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (!isLogLike(lines[i]!) && !isErrorLine(lines[i]!)) {
      out.push(lines[i]!);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < lines.length && (isLogLike(lines[j]!) || isErrorLine(lines[j]!) || lines[j]!.trim() === "")) {
      j++;
    }
    // trim trailing blanks from the run
    let end = j;
    while (end > i && lines[end - 1]!.trim() === "") end--;
    const run = lines.slice(i, end);
    if (run.length > LOG_LINE_THRESHOLD || run.length >= 4) {
      const collapsed = run.length > LOG_LINE_THRESHOLD ? collapseLongLines(run) : collapseRepeated(run);
      out.push(...collapsed);
    } else {
      out.push(...run);
    }
    out.push(...lines.slice(end, j));
    i = j;
  }
  return out.join("\n");
}

function collapseFencedBlocks(text: string): string {
  return text.replace(/(^|\n)(```|~~~)([^\n]*)\n([\s\S]*?)\n\2(?=\n|$)/g, (full, lead: string, fence: string, info: string, body: string) => {
    const lines = body.split("\n");
    if (lines.length <= LOG_LINE_THRESHOLD && !hasLongRepeat(lines)) return full;
    if (lines.length > LOG_LINE_THRESHOLD && !looksLikeLogBlock(lines) && !hasLongRepeat(lines)) {
      // Long code samples that are not logs: leave them, unless they are huge logs.
      if (!looksLikeLogBlock(lines)) return full;
    }
    const collapsed = lines.length > LOG_LINE_THRESHOLD ? collapseLongLines(lines) : collapseRepeated(lines);
    return `${lead}${fence}${info}\n${collapsed.join("\n")}\n${fence}`;
  });
}

function hasLongRepeat(lines: string[]): boolean {
  let run = 1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === lines[i - 1]) {
      run++;
      if (run >= 4) return true;
    } else run = 1;
  }
  return false;
}

function collapseDetails(text: string): string {
  return text.replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi, (block) => {
    const openEnd = block.indexOf(">");
    const closeStart = block.toLowerCase().lastIndexOf("</details>");
    if (openEnd < 0 || closeStart < 0) return block;
    const openTag = block.slice(0, openEnd + 1);
    const inner = block.slice(openEnd + 1, closeStart);
    const closeTag = block.slice(closeStart);
    const summaryMatch = inner.match(/<summary\b[^>]*>[\s\S]*?<\/summary>/i);
    const summary = summaryMatch ? summaryMatch[0] : "";
    const rest = summaryMatch ? inner.replace(summaryMatch[0], "") : inner;
    const lines = rest.replace(/^\n/, "").replace(/\n$/, "").split("\n");
    if (lines.length <= LOG_LINE_THRESHOLD && !hasLongRepeat(lines)) return block;
    const collapsed = lines.length > LOG_LINE_THRESHOLD ? collapseLongLines(lines) : collapseRepeated(lines);
    const summaryPart = summary ? summary + "\n" : "";
    return `${openTag}\n${summaryPart}${collapsed.join("\n")}\n${closeTag}`;
  });
}

/** Collapse noisy logs in a markdown/text body. */
export function collapseLogs(text: string): string {
  if (!text) return text;
  let out = collapseDetails(text);
  out = collapseFencedBlocks(out);
  out = collapsePlainLogRuns(out);
  return out;
}
