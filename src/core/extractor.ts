import type { DiffFileSummary, ExtractedThread, ThreadComment, ThreadKind } from "./types";
import { isBotAuthor } from "./bots";

/**
 * Extract a GitHub issue or pull request thread from a Document.
 *
 * Two sources are supported:
 * 1. Explicit `data-issueclip-*` attributes, used by the offline demo and tests.
 * 2. GitHub's own issue/PR markup (classic timeline and common newer hooks).
 *
 * The function only reads the DOM. It performs no network requests.
 *
 * data-issueclip contract:
 *   [data-issueclip-thread]            root; data-kind, data-repo, data-number, data-state, data-url
 *   [data-issueclip-title]
 *   [data-issueclip-author]            opening author
 *   [data-issueclip-created]           datetime attribute or text
 *   [data-issueclip-state]
 *   [data-issueclip-label]             one element per label
 *   [data-issueclip-body]              opening body
 *   [data-issueclip-comment]           data-id, data-author, data-role, data-bot,
 *                                      data-created, data-selected, data-review, data-file
 *   [data-issueclip-comment-body]      inside a comment
 *   [data-issueclip-diff-file]         data-path, data-additions, data-deletions
 *   [data-issueclip-patch]             inside a diff file
 */

const BLOCK_TAGS = new Set([
  "P", "DIV", "LI", "UL", "OL", "PRE", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6",
  "TR", "TABLE", "SECTION", "ARTICLE", "DETAILS", "SUMMARY", "HR",
]);

/** Convert an element to readable text, preserving line breaks. */
export function elementText(el: Element | null): string {
  if (!el) return "";
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      out += node.nodeValue ?? "";
      return;
    }
    if (node.nodeType !== 1) return;
    const elem = node as Element;
    const tag = elem.tagName.toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
    if (tag === "BR") {
      out += "\n";
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block && out && !out.endsWith("\n")) out += "\n";
    if (tag === "LI") out += "- ";
    for (const child of Array.from(elem.childNodes)) walk(child);
    if (block && !out.endsWith("\n")) out += "\n";
  };
  for (const child of Array.from(el.childNodes)) walk(child);
  return out.replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function attr(el: Element | null, name: string): string | undefined {
  const v = el?.getAttribute(name);
  return v === null || v === undefined ? undefined : v;
}

function textOf(el: Element | null): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function parseThreadUrl(url: string): { repo: string; number: number; kind: ThreadKind } | null {
  const m = url.match(/github\.com\/([^/?#]+)\/([^/?#]+)\/(issues|pull)\/(\d+)/i);
  if (!m) return null;
  return {
    repo: `${m[1]}/${m[2]}`,
    number: Number(m[4]),
    kind: m[3]!.toLowerCase() === "pull" ? "pr" : "issue",
  };
}

function datetimeOf(el: Element | null): string {
  if (!el) return "";
  return (
    el.getAttribute("datetime") ||
    el.querySelector("relative-time, time")?.getAttribute("datetime") ||
    textOf(el)
  );
}

function hasBotBadge(root: Element): boolean {
  const badges = root.querySelectorAll(
    ".Label, .author-badge, [title='Bot'], [aria-label='Bot'], [data-testid='bot-label']",
  );
  for (const b of Array.from(badges)) {
    const label = (b.getAttribute("title") || b.getAttribute("aria-label") || b.textContent || "").trim();
    if (/^bot$/i.test(label)) return true;
  }
  return false;
}

const ROLE_WORDS = ["Owner", "Member", "Collaborator", "Contributor", "Maintainer", "Author", "Mannequin"];

function roleOf(root: Element): string | undefined {
  const explicit = root.querySelector("[data-issueclip-role], .author-association, .timeline-comment-label");
  const candidates = explicit ? [explicit] : Array.from(root.querySelectorAll("span, .Label"));
  for (const el of candidates) {
    const t = textOf(el);
    if (ROLE_WORDS.some((w) => w.toLowerCase() === t.toLowerCase())) return t;
  }
  return undefined;
}

function extractAnnotated(doc: Document, url: string): ExtractedThread | null {
  const root = doc.querySelector("[data-issueclip-thread]");
  if (!root) return null;
  const parsed = parseThreadUrl(attr(root, "data-url") || url);

  const kindAttr = (attr(root, "data-kind") || "").toLowerCase();
  const kind: ThreadKind = kindAttr === "pr" || kindAttr === "pull" ? "pr" : kindAttr === "issue" ? "issue" : parsed?.kind ?? "issue";
  const repo = attr(root, "data-repo") || parsed?.repo || "";
  const number = Number(attr(root, "data-number") || parsed?.number || 0);
  const title = textOf(root.querySelector("[data-issueclip-title]"));
  const author = textOf(root.querySelector("[data-issueclip-author]")).replace(/^@/, "");
  const createdAt = datetimeOf(root.querySelector("[data-issueclip-created]"));
  const state = (attr(root, "data-state") || textOf(root.querySelector("[data-issueclip-state]")) || "").trim();
  const labels = Array.from(root.querySelectorAll("[data-issueclip-label]")).map((el) => textOf(el)).filter(Boolean);
  const bodyEl = root.querySelector("[data-issueclip-body]");
  const body = elementText(bodyEl);

  const comments: ThreadComment[] = [];
  const commentEls = Array.from(root.querySelectorAll("[data-issueclip-comment]"));
  commentEls.forEach((el, i) => {
    const authorName = (attr(el, "data-author") || textOf(el.querySelector("[data-issueclip-comment-author]"))).replace(/^@/, "");
    const botAttr = attr(el, "data-bot");
    const badge = botAttr === "true" || hasBotBadge(el);
    const selectedAttr = attr(el, "data-selected");
    const role = attr(el, "data-role") || roleOf(el);
    const comment: ThreadComment = {
      id: attr(el, "data-id") || el.id || `comment-${i + 1}`,
      author: authorName,
      isBot: botAttr === "false" ? false : isBotAuthor(authorName, badge),
      createdAt: attr(el, "data-created") || datetimeOf(el.querySelector("[data-issueclip-comment-created], time, relative-time")),
      body: elementText(el.querySelector("[data-issueclip-comment-body]") ?? el),
      selected: selectedAttr === "false" ? false : true,
    };
    if (role) comment.authorRole = role;
    if (attr(el, "data-review") === "true") comment.isReviewComment = true;
    const file = attr(el, "data-file");
    if (file) comment.filePath = file;
    comments.push(comment);
  });

  const diffFiles: DiffFileSummary[] = [];
  for (const el of Array.from(root.querySelectorAll("[data-issueclip-diff-file]"))) {
    const file: DiffFileSummary = {
      path: attr(el, "data-path") || textOf(el.querySelector("[data-issueclip-path]")),
      additions: Number(attr(el, "data-additions") || 0),
      deletions: Number(attr(el, "data-deletions") || 0),
    };
    const patchEl = el.querySelector("[data-issueclip-patch]");
    if (patchEl) file.patch = elementText(patchEl);
    diffFiles.push(file);
  }

  const thread: ExtractedThread = {
    kind,
    url: attr(root, "data-url") || url,
    repo,
    number,
    title,
    state,
    author,
    createdAt,
    labels,
    body,
    comments,
  };
  if (diffFiles.length > 0) thread.diffFiles = diffFiles;
  return thread;
}

function githubTitle(doc: Document): string {
  const el =
    doc.querySelector(".js-issue-title") ||
    doc.querySelector("bdi.js-issue-title") ||
    doc.querySelector("[data-testid='issue-title']") ||
    doc.querySelector("h1 .markdown-title") ||
    doc.querySelector("[data-component='PH_Title']") ||
    doc.querySelector("h1");
  return textOf(el);
}

function githubState(doc: Document): string {
  const el =
    doc.querySelector(".State") ||
    doc.querySelector("[data-testid='header-state']") ||
    doc.querySelector("[title^='Status:']");
  const raw = (el?.getAttribute("title") || textOf(el)).replace(/^Status:\s*/i, "").trim();
  return raw;
}

function githubLabels(doc: Document): string[] {
  const nodes = doc.querySelectorAll(
    ".js-issue-labels .IssueLabel, .js-issue-labels a, a.IssueLabel, [data-testid='issue-label']",
  );
  const labels: string[] = [];
  for (const n of Array.from(nodes)) {
    const t = n.getAttribute("data-name") || textOf(n);
    if (t && !labels.includes(t)) labels.push(t);
  }
  return labels;
}

function commentBodyEl(comment: Element): Element | null {
  return (
    comment.querySelector(".comment-body") ||
    comment.querySelector(".js-comment-body") ||
    comment.querySelector(".markdown-body") ||
    comment.querySelector("[data-testid='comment-body']")
  );
}

function commentAuthor(comment: Element): string {
  const el =
    comment.querySelector(".author") ||
    comment.querySelector("[data-testid='author']") ||
    comment.querySelector("a[data-hovercard-type='user']");
  return textOf(el).replace(/^@/, "");
}

function githubDiffFiles(doc: Document): DiffFileSummary[] {
  const files: DiffFileSummary[] = [];
  const nodes = doc.querySelectorAll(".file[data-path], .file, [data-tagsearch-path]");
  const seen = new Set<string>();
  for (const el of Array.from(nodes)) {
    const path =
      el.getAttribute("data-path") ||
      el.getAttribute("data-tagsearch-path") ||
      textOf(el.querySelector(".file-info a, .file-header a"));
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const statText =
      el.querySelector(".diffstat")?.getAttribute("aria-label") ||
      el.querySelector(".diffstat")?.getAttribute("title") ||
      textOf(el.querySelector(".diffstat"));
    const add = statText.match(/(\d+)\s+addition/i);
    const del = statText.match(/(\d+)\s+deletion/i);
    const plus = textOf(el.querySelector(".color-fg-success, .text-green"));
    const minus = textOf(el.querySelector(".color-fg-danger, .text-red"));
    const additions = add ? Number(add[1]) : Number((plus.match(/\d+/) ?? [0])[0]);
    const deletions = del ? Number(del[1]) : Number((minus.match(/\d+/) ?? [0])[0]);
    files.push({ path, additions, deletions });
  }
  return files;
}

function extractGitHub(doc: Document, url: string): ExtractedThread | null {
  const parsed = parseThreadUrl(url);
  const title = githubTitle(doc);
  if (!title && !parsed) return null;
  if (!title) return null;

  const timeline = Array.from(
    doc.querySelectorAll(".timeline-comment, .js-comment-container, [data-testid='comment']"),
  ).filter((el, _i, arr) => !arr.some((other) => other !== el && other.contains(el)));

  let body = "";
  let author = "";
  let createdAt = "";
  const comments: ThreadComment[] = [];

  timeline.forEach((el, index) => {
    const bodyText = elementText(commentBodyEl(el));
    const who = commentAuthor(el);
    const when = datetimeOf(el.querySelector("relative-time, time"));
    if (index === 0) {
      body = bodyText;
      author = who;
      createdAt = when;
      return;
    }
    const badge = hasBotBadge(el);
    const role = roleOf(el);
    const comment: ThreadComment = {
      id: el.id || el.getAttribute("data-id") || `comment-${index}`,
      author: who,
      isBot: isBotAuthor(who, badge),
      createdAt: when,
      body: bodyText,
      selected: true,
    };
    if (role) comment.authorRole = role;
    if (el.classList.contains("review-comment") || el.closest(".review-comment, .js-review-comment")) {
      comment.isReviewComment = true;
    }
    const file = el.getAttribute("data-path") || el.closest("[data-path]")?.getAttribute("data-path");
    if (comment.isReviewComment && file) comment.filePath = file;
    comments.push(comment);
  });

  if (!body) {
    const fallback = doc.querySelector(".comment-body, .markdown-body");
    body = elementText(fallback);
  }
  if (!author) {
    author = textOf(doc.querySelector(".gh-header-meta .author, .gh-header-author, [data-testid='issue-author']")).replace(/^@/, "");
  }

  const kind: ThreadKind = parsed?.kind ?? (doc.querySelector(".file, #files, [data-testid='pr-tab']") ? "pr" : "issue");
  const thread: ExtractedThread = {
    kind,
    url,
    repo: parsed?.repo ?? "",
    number: parsed?.number ?? 0,
    title,
    state: githubState(doc),
    author,
    createdAt,
    labels: githubLabels(doc),
    body,
    comments,
  };
  const diffs = githubDiffFiles(doc);
  if (diffs.length > 0) thread.diffFiles = diffs;
  return thread;
}

/**
 * Extract an issue/PR thread. Returns null when the document does not look
 * like a GitHub issue or pull request.
 */
export function extractGitHubThread(doc: Document, url: string): ExtractedThread | null {
  const annotated = extractAnnotated(doc, url);
  if (annotated) return annotated;
  return extractGitHub(doc, url);
}
