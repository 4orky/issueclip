export type {
  ThreadKind,
  ThreadComment,
  DiffFileSummary,
  ExtractedThread,
  ClipFormat,
  ClipOptions,
  RedactionFinding,
  ClipResult,
} from "./types";
export { DEFAULT_CLIP_OPTIONS } from "./types";

export { isBotAuthor, isKnownBotLogin, normalizeLogin, knownBotLogins } from "./bots";
export { redactText, redactThread, Redactor } from "./redact";
export type { RedactionResult } from "./redact";
export { collapseLogs, LOG_LINE_THRESHOLD } from "./logs";
export { estimateTokens } from "./tokens";
export { keepScore, omissionMarker, fitToBudget } from "./trimmer";
export type { ClipItem, FitResult } from "./trimmer";
export { clipThread, formatThread, formatMarkdown, formatXml } from "./formatter";
export { extractGitHubThread, elementText } from "./extractor";
