import { DEFAULT_CLIP_OPTIONS, type ClipFormat, type ClipOptions } from "../core/index";

/** Preferences persisted by the popup and read by the drawer. */
export type IssueClipPrefs = Pick<
  ClipOptions,
  | "format"
  | "tokenBudget"
  | "excludeBots"
  | "collapseLogs"
  | "redactSecrets"
  | "includeMetadata"
  | "includeDiffSummary"
>;

export const PREFS_KEY = "issueclip.prefs";
export const BUDGET_PRESETS: Array<number | null> = [null, 4000, 8000, 16000, 32000];

export const DEFAULT_PREFS: IssueClipPrefs = {
  format: DEFAULT_CLIP_OPTIONS.format,
  tokenBudget: DEFAULT_CLIP_OPTIONS.tokenBudget,
  excludeBots: DEFAULT_CLIP_OPTIONS.excludeBots,
  collapseLogs: DEFAULT_CLIP_OPTIONS.collapseLogs,
  redactSecrets: DEFAULT_CLIP_OPTIONS.redactSecrets,
  includeMetadata: DEFAULT_CLIP_OPTIONS.includeMetadata,
  includeDiffSummary: DEFAULT_CLIP_OPTIONS.includeDiffSummary,
};

interface ChromeStorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function chromeStorage(): ChromeStorageArea | null {
  const c = (globalThis as { chrome?: { storage?: { local?: ChromeStorageArea }; runtime?: { id?: string } } }).chrome;
  if (c?.runtime?.id && c.storage?.local) return c.storage.local;
  return null;
}

/** Coerce unknown stored data into valid preferences, falling back to defaults field by field. */
export function sanitizePrefs(raw: unknown): IssueClipPrefs {
  const out: IssueClipPrefs = { ...DEFAULT_PREFS };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const fmt = r.format as ClipFormat;
  if (fmt === "markdown" || fmt === "xml") out.format = fmt;
  if (r.tokenBudget === null) out.tokenBudget = null;
  else if (typeof r.tokenBudget === "number" && Number.isFinite(r.tokenBudget) && r.tokenBudget > 0) {
    out.tokenBudget = Math.round(r.tokenBudget);
  }
  for (const k of ["excludeBots", "collapseLogs", "redactSecrets", "includeMetadata", "includeDiffSummary"] as const) {
    if (typeof r[k] === "boolean") out[k] = r[k] as boolean;
  }
  return out;
}

/** Load preferences: chrome.storage.local inside the extension, else localStorage, else defaults. */
export async function loadPrefs(): Promise<IssueClipPrefs> {
  const area = chromeStorage();
  if (area) {
    try {
      const data = await area.get(PREFS_KEY);
      return sanitizePrefs(data[PREFS_KEY]);
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }
  try {
    const raw = globalThis.localStorage?.getItem(PREFS_KEY);
    if (raw) return sanitizePrefs(JSON.parse(raw));
  } catch {
    /* storage unavailable (private mode, sandbox) */
  }
  return { ...DEFAULT_PREFS };
}

export async function savePrefs(prefs: IssueClipPrefs): Promise<void> {
  const clean = sanitizePrefs(prefs);
  const area = chromeStorage();
  if (area) {
    try {
      await area.set({ [PREFS_KEY]: clean });
      return;
    } catch {
      /* fall through */
    }
  }
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
}
