import type {
  ClipOptions,
  ClipResult,
  DiffFileSummary,
  ExtractedThread,
  RedactionFinding,
  ThreadComment,
} from "./types";
import { collapseLogs } from "./logs";
import { Redactor, redactThreadFields } from "./redact";
import { estimateTokens } from "./tokens";
import { fitToBudget, omissionMarker, type ClipItem } from "./trimmer";

export { omissionMarker };

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function kindLabel(kind: ExtractedThread["kind"]): string {
  return kind === "pr" ? "Pull Request" : "Issue";
}

function commentHeading(c: ThreadComment): string {
  const role = c.authorRole ? ` (${c.authorRole})` : "";
  const bot = c.isBot ? " [bot]" : "";
  const when = c.createdAt ? ` · ${c.createdAt}` : "";
  const review = c.isReviewComment ? " · review" : "";
  const file = c.filePath ? ` · \`${c.filePath}\`` : "";
  return `### @${c.author}${role}${bot}${when}${review}${file}`;
}

function diffLinesMd(files: DiffFileSummary[]): string[] {
  const lines = ["## Changed files", ""];
  for (const f of files) {
    lines.push(`- \`${f.path}\` (+${f.additions} / -${f.deletions})`);
  }
  const patches = files.filter((f) => f.patch && f.patch.trim());
  if (patches.length > 0) {
    lines.push("");
    for (const f of patches) {
      lines.push(`### \`${f.path}\``, "", "```diff", f.patch!.replace(/\n$/, ""), "```", "");
    }
  }
  return lines;
}

export function formatMarkdown(
  thread: ExtractedThread,
  items: ClipItem[],
  options: Pick<ClipOptions, "includeMetadata" | "includeDiffSummary">,
): string {
  const lines: string[] = [];
  lines.push(`# ${kindLabel(thread.kind)} #${thread.number}: ${thread.title}`);
  lines.push("");
  if (options.includeMetadata) {
    lines.push(`- URL: ${thread.url}`);
    lines.push(`- Repository: ${thread.repo}`);
    lines.push(`- State: ${thread.state}`);
    lines.push(`- Author: @${thread.author}`);
    if (thread.createdAt) lines.push(`- Created: ${thread.createdAt}`);
    if (thread.labels.length > 0) lines.push(`- Labels: ${thread.labels.join(", ")}`);
    lines.push("");
  }
  lines.push(thread.kind === "pr" ? "## Description" : "## Description");
  lines.push("");
  lines.push(thread.body.trim() ? thread.body.trimEnd() : "_(no description)_");
  lines.push("");

  const hasComments = items.length > 0;
  if (hasComments) {
    lines.push("## Comments");
    lines.push("");
    for (const item of items) {
      if (item.type === "omitted") {
        lines.push(item.marker);
        lines.push("");
      } else {
        lines.push(commentHeading(item.comment));
        lines.push("");
        lines.push(item.comment.body.trimEnd());
        lines.push("");
      }
    }
  }

  if (options.includeDiffSummary && thread.diffFiles && thread.diffFiles.length > 0) {
    lines.push(...diffLinesMd(thread.diffFiles));
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export function formatXml(
  thread: ExtractedThread,
  items: ClipItem[],
  options: Pick<ClipOptions, "includeMetadata" | "includeDiffSummary">,
): string {
  const lines: string[] = [];
  lines.push(`<github_thread kind="${thread.kind}" repo="${escapeXml(thread.repo)}" number="${thread.number}">`);
  lines.push(`  <title>${escapeXml(thread.title)}</title>`);
  if (options.includeMetadata) {
    lines.push("  <metadata>");
    lines.push(`    <url>${escapeXml(thread.url)}</url>`);
    lines.push(`    <state>${escapeXml(thread.state)}</state>`);
    lines.push(`    <author>${escapeXml(thread.author)}</author>`);
    if (thread.createdAt) lines.push(`    <created_at>${escapeXml(thread.createdAt)}</created_at>`);
    if (thread.labels.length > 0) {
      lines.push("    <labels>");
      for (const label of thread.labels) lines.push(`      <label>${escapeXml(label)}</label>`);
      lines.push("    </labels>");
    }
    lines.push("  </metadata>");
  }
  lines.push(`  <body>${escapeXml(thread.body)}</body>`);
  if (items.length > 0) {
    lines.push("  <comments>");
    for (const item of items) {
      if (item.type === "omitted") {
        lines.push(`    <omitted count="${item.count}">${escapeXml(item.marker)}</omitted>`);
      } else {
        const c = item.comment;
        const attrs = [
          `id="${escapeXml(c.id)}"`,
          `author="${escapeXml(c.author)}"`,
          c.authorRole ? `role="${escapeXml(c.authorRole)}"` : "",
          `bot="${c.isBot ? "true" : "false"}"`,
          c.createdAt ? `created_at="${escapeXml(c.createdAt)}"` : "",
          c.isReviewComment ? `review="true"` : "",
          c.filePath ? `file="${escapeXml(c.filePath)}"` : "",
        ]
          .filter(Boolean)
          .join(" ");
        lines.push(`    <comment ${attrs}>${escapeXml(c.body)}</comment>`);
      }
    }
    lines.push("  </comments>");
  }
  if (options.includeDiffSummary && thread.diffFiles && thread.diffFiles.length > 0) {
    lines.push("  <changed_files>");
    for (const f of thread.diffFiles) {
      if (f.patch && f.patch.trim()) {
        lines.push(
          `    <file path="${escapeXml(f.path)}" additions="${f.additions}" deletions="${f.deletions}">${escapeXml(f.patch)}</file>`,
        );
      } else {
        lines.push(
          `    <file path="${escapeXml(f.path)}" additions="${f.additions}" deletions="${f.deletions}" />`,
        );
      }
    }
    lines.push("  </changed_files>");
  }
  lines.push("</github_thread>");
  return lines.join("\n") + "\n";
}

export function formatThread(
  thread: ExtractedThread,
  items: ClipItem[],
  options: ClipOptions,
): string {
  return options.format === "xml"
    ? formatXml(thread, items, options)
    : formatMarkdown(thread, items, options);
}

function selectComments(thread: ExtractedThread, options: ClipOptions): ThreadComment[] {
  if (options.selectedCommentIds) {
    const allow = new Set(options.selectedCommentIds);
    return thread.comments.filter((c) => allow.has(c.id));
  }
  return thread.comments.filter((c) => c.selected !== false);
}

function cloneThread(thread: ExtractedThread): ExtractedThread {
  return structuredClone(thread);
}

/**
 * Build a clean clip of an extracted issue/PR thread.
 * Never mutates `thread`.
 */
export function clipThread(thread: ExtractedThread, options: ClipOptions): ClipResult {
  const work = cloneThread(thread);

  let comments = selectComments(work, options);
  let botCommentsFiltered = 0;
  if (options.excludeBots) {
    const before = comments.length;
    comments = comments.filter((c) => !c.isBot);
    botCommentsFiltered = before - comments.length;
  }

  // Redact BEFORE collapsing logs or trimming to a token budget, so multi-line
  // secrets (PEM blocks) and secrets near a cut boundary are recognised in full
  // and never left half-collapsed or half-truncated in the output.
  let redactions: RedactionFinding[] = [];
  if (options.redactSecrets) {
    const redactor = new Redactor();
    work.comments = comments;
    redactThreadFields(work, redactor);
    comments = work.comments;
    redactions = redactor.findings();
  }

  if (options.collapseLogs) {
    work.body = collapseLogs(work.body);
    comments = comments.map((c) => ({ ...c, body: collapseLogs(c.body) }));
    if (work.diffFiles) {
      work.diffFiles = work.diffFiles.map((f) =>
        f.patch !== undefined ? { ...f, patch: collapseLogs(f.patch) } : { ...f },
      );
    }
  }

  work.comments = comments;

  const fitted = fitToBudget(work, comments, options, (t, items) => formatThread(t, items, options));

  return {
    output: fitted.output,
    estimatedTokens: estimateTokens(fitted.output),
    rawTokens: fitted.rawTokens,
    tokenBudget: options.tokenBudget,
    trimmed: fitted.trimmed,
    keptCommentCount: fitted.keptCommentCount,
    droppedCommentCount: fitted.droppedCommentCount,
    botCommentsFiltered,
    redactions,
  };
}
