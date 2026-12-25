/** IssueClip core types. Pure data — no DOM, no network. */

export type ThreadKind = "issue" | "pr";

export interface ThreadComment {
  id: string;
  author: string;
  authorRole?: string;
  isBot: boolean;
  createdAt: string;
  body: string;
  isReviewComment?: boolean;
  filePath?: string;
  selected: boolean;
}

export interface DiffFileSummary {
  path: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export interface ExtractedThread {
  kind: ThreadKind;
  url: string;
  repo: string;
  number: number;
  title: string;
  state: string;
  author: string;
  createdAt: string;
  labels: string[];
  body: string;
  comments: ThreadComment[];
  diffFiles?: DiffFileSummary[];
}

export type ClipFormat = "markdown" | "xml";

export interface ClipOptions {
  format: ClipFormat;
  /** null = no budget. Otherwise the clip is trimmed to fit this many estimated tokens. */
  tokenBudget: number | null;
  excludeBots: boolean;
  collapseLogs: boolean;
  redactSecrets: boolean;
  includeMetadata: boolean;
  includeDiffSummary: boolean;
  /** When set, only comments whose id is listed are considered (overrides comment.selected). */
  selectedCommentIds?: string[];
}

export interface RedactionFinding {
  kind: string;
  count: number;
  placeholder: string;
}

export interface ClipResult {
  output: string;
  estimatedTokens: number;
  rawTokens: number;
  tokenBudget: number | null;
  trimmed: boolean;
  keptCommentCount: number;
  droppedCommentCount: number;
  botCommentsFiltered: number;
  redactions: RedactionFinding[];
}

export const DEFAULT_CLIP_OPTIONS: ClipOptions = {
  format: "markdown",
  tokenBudget: null,
  excludeBots: true,
  collapseLogs: true,
  redactSecrets: true,
  includeMetadata: true,
  includeDiffSummary: true,
};
