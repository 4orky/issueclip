import {
  clipThread,
  extractGitHubThread,
  type ClipOptions,
  type ClipResult,
  type ExtractedThread,
  type ThreadComment,
} from "../core/index";
import { BUDGET_PRESETS, loadPrefs, type IssueClipPrefs } from "../shared/prefs";
import { DRAWER_CSS } from "./styles";

export interface MountOptions {
  /** Force a theme instead of auto-detecting from the page / OS. */
  theme?: "light" | "dark";
  /** Open the drawer immediately after mounting. */
  open?: boolean;
}

export interface IssueClipHandle {
  open(): void;
  close(): void;
  refresh(): void;
  destroy(): void;
  getResult(): ClipResult | null;
  getThread(): ExtractedThread | null;
  readonly host: HTMLElement;
}

const HOST_ID = "issueclip-host";

const ICON_CLIP = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H5M11 2.5h1.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H11" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M6.5 6h3M6.5 8.5h3M6.5 11h1.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
const ICON_CLOSE = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;

const KIND_LABELS: Record<string, string> = {
  GITHUB_TOKEN: "GitHub Token",
  OPENAI_KEY: "OpenAI Key",
  ANTHROPIC_KEY: "Anthropic Key",
  GOOGLE_API_KEY: "Google API Key",
  XAI_KEY: "xAI Key",
  AWS_ACCESS_KEY: "AWS Access Key",
  SLACK_TOKEN: "Slack Token",
  JWT: "JWT",
  DB_PASSWORD: "DB URI 密码",
  BEARER_TOKEN: "Bearer Token",
  ENV_SECRET: ".env 变量",
  PRIVATE_KEY: "私钥",
};

const SHORT_ACK =
  /^(?:\+1|-1|👍|👌|thanks?(?: you)?!?|thx|ty|lgtm!?|ok(?:ay)?|done|same(?: here)?|bump|ping|收到|谢谢|好的|\/?(?:retest|test))\W*$/i;

function isShortAck(c: ThreadComment): boolean {
  const t = c.body.replace(/\s+/g, " ").trim();
  if (!t) return true;
  return t.length <= 60 && SHORT_ACK.test(t);
}

function shortDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

function budgetLabel(b: number | null): string {
  if (b === null) return "不限";
  return b % 1000 === 0 ? `${b / 1000}k` : String(b);
}

function detectTheme(doc: Document): "light" | "dark" {
  const html = doc.documentElement;
  const explicit = (html.getAttribute("data-issueclip-theme") || "").toLowerCase();
  if (explicit === "dark" || explicit === "light") return explicit;
  const mode = (html.getAttribute("data-color-mode") || "").toLowerCase();
  const lightTheme = (html.getAttribute("data-light-theme") || "").toLowerCase();
  const darkTheme = (html.getAttribute("data-dark-theme") || "").toLowerCase();
  const prefersDark = !!doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)").matches;
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  if (mode === "auto") {
    const active = prefersDark ? darkTheme : lightTheme;
    if (active) return active.includes("dark") ? "dark" : "light";
    return prefersDark ? "dark" : "light";
  }
  const dt = (html.getAttribute("data-theme") || "").toLowerCase();
  if (dt.includes("dark")) return "dark";
  if (dt.includes("light")) return "light";
  return prefersDark ? "dark" : "light";
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

async function copyText(doc: Document, text: string): Promise<boolean> {
  const nav = doc.defaultView?.navigator;
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      /* fall back */
    }
  }
  try {
    const ta = doc.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    doc.body.appendChild(ta);
    ta.select();
    const ok = doc.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function downloadText(doc: Document, text: string, filename: string, mime: string): void {
  const win = doc.defaultView;
  if (!win) return;
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  win.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Mount the IssueClip trigger + Shadow DOM drawer on a document.
 * Used by both the MV3 content script and the offline demo playground.
 */
export function mountIssueClip(
  doc: Document = document,
  url?: string,
  mountOptions: MountOptions = {},
): IssueClipHandle {
  const win = doc.defaultView ?? window;
  const existing = doc.getElementById(HOST_ID) as (HTMLElement & { __issueclip?: IssueClipHandle }) | null;
  if (existing?.__issueclip) {
    existing.__issueclip.refresh();
    return existing.__issueclip;
  }

  const host = el(doc, "div", { id: HOST_ID });
  host.style.position = "fixed";
  host.style.zIndex = "2147483000";
  host.style.top = "0";
  host.style.right = "0";
  host.style.width = "0";
  host.style.height = "0";
  const shadow = host.attachShadow({ mode: "open" });
  const style = doc.createElement("style");
  style.textContent = DRAWER_CSS;
  shadow.appendChild(style);
  const root = el(doc, "div", { class: "ic-root" });
  shadow.appendChild(root);

  // ---- state ----
  let thread: ExtractedThread | null = null;
  let prefs: IssueClipPrefs | null = null;
  let options: ClipOptions | null = null;
  let selected = new Set<string>();
  let selectionTouched = false;
  let result: ClipResult | null = null;
  let isOpen = false;
  let destroyed = false;
  let currentUrl = url ?? win.location.href;
  let threadKey = "";
  let copyTimer: number | undefined;

  // ---- trigger ----
  const trigger = el(doc, "button", {
    class: "trigger",
    type: "button",
    "data-testid": "issueclip-trigger",
    "aria-haspopup": "dialog",
    "aria-expanded": "false",
    title: "IssueClip：裁剪此讨论串为 AI 上下文",
  });
  trigger.innerHTML = ICON_CLIP;
  trigger.appendChild(el(doc, "span", {}, "IssueClip"));
  const triggerBadge = el(doc, "span", { class: "badge" });
  trigger.appendChild(triggerBadge);
  trigger.hidden = true;
  root.appendChild(trigger);

  // ---- drawer skeleton ----
  const drawer = el(doc, "aside", {
    class: "drawer",
    "data-testid": "issueclip-drawer",
    role: "dialog",
    "aria-modal": "false",
    "aria-label": "IssueClip 上下文裁剪",
  });
  root.appendChild(drawer);

  const head = el(doc, "header", { class: "head" });
  const headMain = el(doc, "div", { class: "head-main" });
  const eyebrow = el(doc, "div", { class: "eyebrow" });
  const kindBadge = el(doc, "span", { class: "kind", "data-testid": "issueclip-kind" });
  const repoLabel = el(doc, "span", { class: "repo" });
  eyebrow.append(kindBadge, repoLabel);
  const titleEl = el(doc, "h2", { class: "title", "data-testid": "issueclip-title" });
  headMain.append(eyebrow, titleEl);
  const closeBtn = el(doc, "button", { class: "iconbtn", type: "button", "aria-label": "关闭", "data-testid": "issueclip-close" });
  closeBtn.innerHTML = ICON_CLOSE;
  head.append(headMain, closeBtn);
  drawer.appendChild(head);

  const body = el(doc, "div", { class: "body" });
  drawer.appendChild(body);

  // tokens
  const tokSec = el(doc, "section", { class: "section" });
  const tokRow = el(doc, "div", { class: "label-row" });
  tokRow.appendChild(el(doc, "span", { class: "label" }, "Token 预算"));
  const seg = el(doc, "div", { class: "seg", role: "group", "aria-label": "输出格式" });
  const fmtMd = el(doc, "button", { type: "button", "data-testid": "issueclip-format-markdown" }, "Markdown");
  const fmtXml = el(doc, "button", { type: "button", "data-testid": "issueclip-format-xml" }, "XML");
  seg.append(fmtMd, fmtXml);
  tokRow.appendChild(seg);
  const tokens = el(doc, "div", { class: "tokens" });
  const tokBig = el(doc, "span", { class: "big", "data-testid": "issueclip-tokens" }, "0");
  const tokUnit = el(doc, "span", { class: "unit" }, "tokens");
  const tokRaw = el(doc, "span", { class: "raw", "data-testid": "issueclip-raw-tokens" });
  tokens.append(tokBig, tokUnit, tokRaw);
  const bar = el(doc, "div", { class: "bar", role: "progressbar", "aria-label": "Token 用量" });
  const barFill = el(doc, "i");
  bar.appendChild(barFill);
  const budgetNote = el(doc, "p", { class: "budget-note", "data-testid": "issueclip-budget-note" });
  const pills = el(doc, "div", { class: "pills", role: "group", "aria-label": "预算" });
  const pillEls = new Map<number | null, HTMLButtonElement>();
  for (const b of BUDGET_PRESETS) {
    const p = el(doc, "button", {
      class: "pill",
      type: "button",
      "data-testid": `issueclip-budget-${b === null ? "none" : b}`,
      "data-budget": b === null ? "none" : String(b),
    }, budgetLabel(b));
    p.addEventListener("click", () => {
      if (!options) return;
      options.tokenBudget = b;
      render();
    });
    pillEls.set(b, p);
    pills.appendChild(p);
  }
  tokSec.append(tokRow, tokens, bar, budgetNote, pills);
  body.appendChild(tokSec);

  // toggles
  const togSec = el(doc, "section", { class: "section" });
  const togRow = el(doc, "div", { class: "label-row" });
  togRow.appendChild(el(doc, "span", { class: "label" }, "过滤与隐私"));
  togSec.appendChild(togRow);
  const toggles = el(doc, "div", { class: "toggles" });
  type BoolKey = "excludeBots" | "collapseLogs" | "redactSecrets" | "includeMetadata" | "includeDiffSummary";
  const toggleDefs: Array<{ key: BoolKey; name: string }> = [
    { key: "excludeBots", name: "过滤机器人评论" },
    { key: "collapseLogs", name: "折叠冗长日志" },
    { key: "redactSecrets", name: "敏感密钥脱敏" },
    { key: "includeMetadata", name: "包含元数据" },
    { key: "includeDiffSummary", name: "PR 变更文件摘要" },
  ];
  const toggleInputs = new Map<BoolKey, HTMLInputElement>();
  const toggleMetas = new Map<BoolKey, HTMLElement>();
  const toggleRows = new Map<BoolKey, HTMLElement>();
  let redactionBox: HTMLDetailsElement;
  for (const def of toggleDefs) {
    const row = el(doc, "label", { class: "toggle" });
    const txt = el(doc, "span", { class: "t-text" });
    txt.appendChild(el(doc, "span", { class: "t-name" }, def.name));
    const meta = el(doc, "span", { class: "t-meta", "data-testid": `issueclip-meta-${def.key}` });
    txt.appendChild(meta);
    const input = el(doc, "input", { type: "checkbox", class: "switch", role: "switch", "data-testid": `issueclip-toggle-${def.key}` });
    input.addEventListener("change", () => {
      if (!options) return;
      options[def.key] = input.checked;
      render();
    });
    row.append(txt, input);
    toggles.appendChild(row);
    toggleInputs.set(def.key, input);
    toggleMetas.set(def.key, meta);
    toggleRows.set(def.key, row);
    if (def.key === "redactSecrets") {
      redactionBox = el(doc, "details", { class: "redactions", "data-testid": "issueclip-redactions" });
      toggles.appendChild(redactionBox);
    }
  }
  togSec.appendChild(toggles);
  body.appendChild(togSec);

  // comments
  const comSec = el(doc, "section", { class: "section" });
  const comRow = el(doc, "div", { class: "label-row" });
  const comLabel = el(doc, "span", { class: "label", "data-testid": "issueclip-comment-count" }, "评论");
  const quick = el(doc, "div", { class: "quick" });
  const allBtn = el(doc, "button", { class: "linkbtn", type: "button", "data-testid": "issueclip-select-all" }, "全选");
  const coreBtn = el(doc, "button", { class: "linkbtn", type: "button", "data-testid": "issueclip-select-core" }, "仅核心");
  quick.append(allBtn, coreBtn);
  comRow.append(comLabel, quick);
  const list = el(doc, "ul", { class: "comments", "data-testid": "issueclip-comments" });
  comSec.append(comRow, list);
  body.appendChild(comSec);

  // preview
  const prevSec = el(doc, "section", { class: "section preview-section" });
  const prevRow = el(doc, "div", { class: "label-row" });
  prevRow.appendChild(el(doc, "span", { class: "label" }, "输出预览"));
  const prevMeta = el(doc, "span", { class: "t-meta", "data-testid": "issueclip-preview-meta" });
  prevMeta.style.fontSize = "11.5px";
  prevMeta.style.color = "var(--ink-3)";
  prevRow.appendChild(prevMeta);
  const preview = el(doc, "pre", { class: "preview", "data-testid": "issueclip-preview", tabindex: "0" });
  const shareNote = el(
    doc,
    "p",
    { class: "share-note", "data-testid": "issueclip-share-note" },
    "本地处理不代表私有仓库的导出内容可以不经检查就对外分享。Issue / PR 内容对 AI 属于外部不可信输入；脱敏仅为尽力而为，粘贴到 AI 工具前请先检查预览。",
  );
  prevSec.append(prevRow, preview, shareNote);
  body.appendChild(prevSec);

  // footer
  const foot = el(doc, "footer", { class: "foot" });
  const copyBtn = el(doc, "button", { class: "primary", type: "button", "data-testid": "issueclip-copy" }, "复制上下文");
  const dlBtn = el(doc, "button", { class: "secondary", type: "button", "data-testid": "issueclip-download" }, "下载 .md");
  foot.append(copyBtn, dlBtn);
  drawer.appendChild(foot);

  // ---- logic ----
  function applyTheme(): void {
    root.setAttribute("data-theme", mountOptions.theme ?? detectTheme(doc));
  }

  function extract(): ExtractedThread | null {
    try {
      const t = extractGitHubThread(doc, currentUrl);
      if (!t || !t.title) return null;
      return t;
    } catch {
      return null;
    }
  }

  function syncSelection(t: ExtractedThread): void {
    const ids = new Set(t.comments.map((c) => c.id));
    if (!selectionTouched) {
      selected = new Set(t.comments.filter((c) => c.selected !== false).map((c) => c.id));
      return;
    }
    for (const id of Array.from(selected)) if (!ids.has(id)) selected.delete(id);
  }

  function compute(): void {
    if (!thread || !options) {
      result = null;
      return;
    }
    result = clipThread(thread, { ...options, selectedCommentIds: Array.from(selected) });
  }

  function renderComments(): void {
    if (!thread || !options) return;
    list.replaceChildren();
    const visible = thread.comments.filter((c) => !(options!.excludeBots && c.isBot));
    const chosen = visible.filter((c) => selected.has(c.id)).length;
    comLabel.textContent = `评论 · 已选 ${chosen}/${visible.length}`;
    if (visible.length === 0) {
      list.appendChild(el(doc, "li", { class: "empty" }, thread.comments.length ? "机器人评论已全部过滤" : "此讨论串暂无评论"));
      return;
    }
    for (const c of visible) {
      const li = el(doc, "li", { class: "comment", "data-comment-id": c.id });
      const on = selected.has(c.id);
      if (!on) li.classList.add("off");
      const cb = el(doc, "input", {
        type: "checkbox",
        "data-testid": "issueclip-comment-checkbox",
        "aria-label": `包含 @${c.author} 的评论`,
      });
      cb.checked = on;
      cb.addEventListener("change", () => {
        selectionTouched = true;
        if (cb.checked) selected.add(c.id);
        else selected.delete(c.id);
        render();
      });
      const main = el(doc, "div");
      const h = el(doc, "div", { class: "c-head" });
      h.appendChild(el(doc, "span", { class: "c-author" }, `@${c.author}`));
      if (c.isBot) h.appendChild(el(doc, "span", { class: "tag bot" }, "BOT"));
      else if (c.authorRole) h.appendChild(el(doc, "span", { class: "tag" }, c.authorRole));
      if (c.isReviewComment) h.appendChild(el(doc, "span", { class: "tag" }, "review"));
      const date = shortDate(c.createdAt);
      if (date) h.appendChild(el(doc, "span", { class: "c-date" }, date));
      const prev = c.body.replace(/\s+/g, " ").trim() || "（空）";
      main.append(h, el(doc, "div", { class: "c-prev" }, prev));
      li.append(cb, main);
      li.addEventListener("click", (e) => {
        if (e.target === cb) return;
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event("change"));
      });
      list.appendChild(li);
    }
  }

  function render(): void {
    applyTheme();
    if (!thread || !options) return;
    compute();
    const r = result!;
    const t = thread;
    kindBadge.textContent = `${t.kind === "pr" ? "PR" : "Issue"} #${t.number}`;
    repoLabel.textContent = t.repo;
    titleEl.textContent = t.title;
    triggerBadge.textContent = `${t.kind === "pr" ? "PR" : "Issue"} #${t.number}`;

    tokBig.textContent = fmtNum(r.estimatedTokens);
    const saved = r.rawTokens > 0 ? Math.round((1 - r.estimatedTokens / r.rawTokens) * 100) : 0;
    tokRaw.replaceChildren(doc.createTextNode(`原始 ${fmtNum(r.rawTokens)}`));
    if (saved > 0) {
      tokRaw.appendChild(doc.createTextNode(" · "));
      tokRaw.appendChild(el(doc, "span", { class: "saved" }, `省 ${saved}%`));
    }
    const budget = options.tokenBudget;
    let pct: number;
    if (budget) pct = Math.min(100, (r.estimatedTokens / budget) * 100);
    else pct = r.rawTokens > 0 ? Math.min(100, (r.estimatedTokens / r.rawTokens) * 100) : 0;
    barFill.style.width = `${pct}%`;
    bar.classList.toggle("trimmed", r.trimmed);
    bar.setAttribute("aria-valuenow", String(r.estimatedTokens));
    if (budget) bar.setAttribute("aria-valuemax", String(budget));
    budgetNote.classList.toggle("trimmed", r.trimmed);
    if (r.trimmed) {
      budgetNote.textContent =
        r.droppedCommentCount > 0
          ? `已按 ${budgetLabel(budget)} 预算裁剪：省略 ${r.droppedCommentCount} 条中间评论，保留开头与最新讨论`
          : `已按 ${budgetLabel(budget)} 预算裁剪：正文过长，已截短并保留关键内容`;
    } else if (budget) {
      budgetNote.textContent = `预算 ${budgetLabel(budget)} · 已用 ${Math.round((r.estimatedTokens / budget) * 100)}%`;
    } else {
      budgetNote.textContent = "未设预算 · 保留全部已选内容";
    }
    for (const [b, p] of pillEls) p.setAttribute("aria-pressed", String(b === budget));

    fmtMd.setAttribute("aria-pressed", String(options.format === "markdown"));
    fmtXml.setAttribute("aria-pressed", String(options.format === "xml"));

    for (const def of toggleDefs) toggleInputs.get(def.key)!.checked = options[def.key];
    const botMeta = toggleMetas.get("excludeBots")!;
    botMeta.textContent = options.excludeBots
      ? r.botCommentsFiltered > 0 ? `已过滤 ${r.botCommentsFiltered} 条` : ""
      : `${t.comments.filter((c) => c.isBot).length} 条机器人评论已包含`;
    const logMeta = toggleMetas.get("collapseLogs")!;
    logMeta.textContent = options.collapseLogs ? "长 CI 日志保留首尾与报错行" : "";
    const redCount = r.redactions.reduce((s, f) => s + f.count, 0);
    const redMeta = toggleMetas.get("redactSecrets")!;
    redMeta.textContent = options.redactSecrets
      ? redCount > 0 ? `已脱敏 ${redCount} 处` : "未发现密钥"
      : "已关闭 · 输出可能含密钥";
    redMeta.classList.toggle("warn", (!options.redactSecrets) || redCount > 0);
    if (options.redactSecrets && redCount > 0) redMeta.classList.remove("warn");
    redactionBox!.hidden = !(options.redactSecrets && r.redactions.length > 0);
    redactionBox!.replaceChildren();
    if (!redactionBox!.hidden) {
      redactionBox!.appendChild(el(doc, "summary", {}, `脱敏明细 · ${r.redactions.length} 类`));
      const ul = el(doc, "ul");
      for (const f of r.redactions) {
        const li = el(doc, "li");
        const left = el(doc, "span", {}, KIND_LABELS[f.kind] ?? f.kind);
        left.appendChild(doc.createTextNode(" "));
        left.appendChild(el(doc, "code", {}, f.placeholder));
        li.append(left, el(doc, "span", { class: "n" }, `×${f.count}`));
        ul.appendChild(li);
      }
      redactionBox!.appendChild(ul);
    }
    const hasDiff = t.kind === "pr" || (t.diffFiles?.length ?? 0) > 0;
    toggleRows.get("includeDiffSummary")!.hidden = !hasDiff;
    toggleMetas.get("includeDiffSummary")!.textContent = hasDiff && t.diffFiles ? `${t.diffFiles.length} 个文件` : "";

    renderComments();

    preview.textContent = r.output;
    preview.setAttribute("data-format", options.format);
    preview.setAttribute("data-trimmed", String(r.trimmed));
    preview.setAttribute("data-kept", String(r.keptCommentCount));
    preview.setAttribute("data-tokens", String(r.estimatedTokens));
    prevMeta.textContent = `保留 ${r.keptCommentCount} 条评论 · ${options.format === "xml" ? "XML" : "Markdown"}`;
    dlBtn.textContent = options.format === "xml" ? "下载 .xml" : "下载 .md";
    if (!copyBtn.classList.contains("done")) copyBtn.textContent = "复制上下文";
  }

  async function ensurePrefs(): Promise<void> {
    if (prefs) return;
    prefs = await loadPrefs();
    options = { ...prefs };
  }

  function refresh(): void {
    if (destroyed) return;
    currentUrl = url ?? win.location.href;
    thread = extract();
    if (thread) {
      const key = `${thread.repo}#${thread.kind}#${thread.number}`;
      if (key !== threadKey) {
        threadKey = key;
        selectionTouched = false;
        if (prefs) options = { ...prefs };
      }
    }
    if (!thread) {
      trigger.hidden = true;
      if (isOpen) close();
      return;
    }
    trigger.hidden = isOpen;
    syncSelection(thread);
    if (options) render();
    else void ensurePrefs().then(() => { if (thread) { syncSelection(thread); render(); } });
  }

  function open(): void {
    if (!thread) refresh();
    if (!thread) return;
    isOpen = true;
    void ensurePrefs().then(() => {
      render();
      drawer.classList.add("open");
      trigger.hidden = true;
      trigger.setAttribute("aria-expanded", "true");
      closeBtn.focus({ preventScroll: true });
    });
  }

  function close(): void {
    isOpen = false;
    drawer.classList.remove("open");
    trigger.setAttribute("aria-expanded", "false");
    trigger.hidden = !thread;
  }

  trigger.addEventListener("click", () => open());
  closeBtn.addEventListener("click", () => close());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && isOpen) {
      e.stopPropagation();
      close();
      trigger.focus({ preventScroll: true });
    }
  };
  shadow.addEventListener("keydown", onKey as EventListener);
  doc.addEventListener("keydown", onKey);

  fmtMd.addEventListener("click", () => { if (options) { options.format = "markdown"; render(); } });
  fmtXml.addEventListener("click", () => { if (options) { options.format = "xml"; render(); } });

  allBtn.addEventListener("click", () => {
    if (!thread || !options) return;
    selectionTouched = false;
    selected = new Set(thread.comments.map((c) => c.id));
    render();
  });
  coreBtn.addEventListener("click", () => {
    if (!thread) return;
    selectionTouched = true;
    selected = new Set(thread.comments.filter((c) => !c.isBot && !isShortAck(c)).map((c) => c.id));
    render();
  });

  copyBtn.addEventListener("click", async () => {
    if (!result) return;
    const text = result.output;
    const ok = await copyText(doc, text);
    host.setAttribute("data-last-copied", ok ? text : "");
    host.setAttribute("data-copy-ok", String(ok));
    copyBtn.classList.toggle("done", ok);
    copyBtn.textContent = ok ? `已复制 · ${fmtNum(result.estimatedTokens)} tokens` : "复制失败，请手动选择预览内容";
    if (copyTimer) win.clearTimeout(copyTimer);
    copyTimer = win.setTimeout(() => {
      copyBtn.classList.remove("done");
      copyBtn.textContent = "复制上下文";
    }, 2200);
  });

  dlBtn.addEventListener("click", () => {
    if (!result || !thread || !options) return;
    const ext = options.format === "xml" ? "xml" : "md";
    const repoSlug = (thread.repo || "thread").replace(/[^\w.-]+/g, "-");
    downloadText(
      doc,
      result.output,
      `${repoSlug}-${thread.kind}-${thread.number}.${ext}`,
      ext === "xml" ? "application/xml" : "text/markdown",
    );
  });

  // React to preference changes made in the popup.
  const chromeApi = (globalThis as { chrome?: { storage?: { onChanged?: { addListener(cb: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void } } } }).chrome;
  chromeApi?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes["issueclip.prefs"]) return;
    void loadPrefs().then((p) => {
      prefs = p;
      options = { ...p };
      if (thread) render();
    });
  });

  const mql = win.matchMedia?.("(prefers-color-scheme: dark)");
  const onScheme = () => applyTheme();
  mql?.addEventListener?.("change", onScheme);
  const themeObserver = new MutationObserver(() => applyTheme());
  themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-color-mode", "data-theme", "data-issueclip-theme", "data-light-theme", "data-dark-theme"] });

  doc.body.appendChild(host);
  applyTheme();

  const handle: IssueClipHandle = {
    open,
    close,
    refresh,
    destroy() {
      destroyed = true;
      themeObserver.disconnect();
      mql?.removeEventListener?.("change", onScheme);
      doc.removeEventListener("keydown", onKey);
      host.remove();
    },
    getResult: () => result,
    getThread: () => thread,
    host,
  };
  (host as HTMLElement & { __issueclip?: IssueClipHandle }).__issueclip = handle;
  if (url !== undefined) {
    // Pin the URL only when explicitly provided by the caller.
  }
  refresh();
  if (mountOptions.open) open();
  return handle;
}
