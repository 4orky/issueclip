import { BUDGET_PRESETS, loadPrefs, savePrefs, type IssueClipPrefs } from "../shared/prefs";

interface ChromeLike {
  runtime?: { id?: string; getURL?(path: string): string };
  tabs?: {
    query(q: { active: boolean; currentWindow: boolean }): Promise<Array<{ url?: string }>>;
    create(o: { url: string }): Promise<unknown>;
  };
}

const chromeApi = (globalThis as { chrome?: ChromeLike }).chrome;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let prefs: IssueClipPrefs;
let savedTimer: number | undefined;

function flashSaved(): void {
  const s = $("saved");
  s.textContent = "已保存";
  s.classList.add("show");
  if (savedTimer) window.clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => s.classList.remove("show"), 1400);
}

async function persist(): Promise<void> {
  await savePrefs(prefs);
  flashSaved();
}

function render(): void {
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-format]"))) {
    b.setAttribute("aria-pressed", String(b.dataset.format === prefs.format));
  }
  for (const b of Array.from($("budgets").querySelectorAll<HTMLButtonElement>("button"))) {
    const v = b.dataset.budget === "none" ? null : Number(b.dataset.budget);
    b.setAttribute("aria-pressed", String(v === prefs.tokenBudget));
  }
  for (const input of Array.from($("toggles").querySelectorAll<HTMLInputElement>("input"))) {
    input.checked = Boolean(prefs[input.dataset.key as keyof IssueClipPrefs]);
  }
}

const TOGGLES: Array<[keyof IssueClipPrefs, string]> = [
  ["excludeBots", "过滤机器人评论"],
  ["collapseLogs", "折叠冗长日志"],
  ["redactSecrets", "敏感密钥脱敏"],
  ["includeMetadata", "包含元数据"],
  ["includeDiffSummary", "PR 变更文件摘要"],
];

function buildControls(): void {
  const budgets = $("budgets");
  for (const b of BUDGET_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill";
    btn.dataset.budget = b === null ? "none" : String(b);
    btn.dataset.testid = `popup-budget-${b === null ? "none" : b}`;
    btn.textContent = b === null ? "不限" : `${b / 1000}k`;
    btn.addEventListener("click", () => {
      prefs.tokenBudget = b;
      render();
      void persist();
    });
    budgets.appendChild(btn);
  }
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-format]"))) {
    b.addEventListener("click", () => {
      prefs.format = b.dataset.format === "xml" ? "xml" : "markdown";
      render();
      void persist();
    });
  }
  const toggles = $("toggles");
  for (const [key, name] of TOGGLES) {
    const label = document.createElement("label");
    label.className = "toggle";
    const span = document.createElement("span");
    span.textContent = name;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "switch";
    input.setAttribute("role", "switch");
    input.dataset.key = key;
    input.dataset.testid = `popup-toggle-${key}`;
    input.addEventListener("change", () => {
      (prefs as unknown as Record<string, unknown>)[key] = input.checked;
      void persist();
    });
    label.append(span, input);
    toggles.appendChild(label);
  }
}

const THREAD_RE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/\d+/;

async function showStatus(): Promise<void> {
  const text = $("status-text");
  const dot = $("status-dot");
  if (!chromeApi?.tabs?.query) {
    text.textContent = "在 GitHub Issue / PR 页面点击右上角 IssueClip 即可使用";
    return;
  }
  try {
    const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url ?? "";
    if (THREAD_RE.test(url)) {
      text.textContent = "当前页面可用 · 点击页面右上角 IssueClip";
      dot.classList.add("on");
    } else if (url) {
      text.textContent = "当前页面不是 GitHub Issue / PR";
    } else {
      text.textContent = "在 GitHub Issue / PR 页面点击右上角 IssueClip 即可使用";
    }
  } catch {
    text.textContent = "在 GitHub Issue / PR 页面点击右上角 IssueClip 即可使用";
  }
}

function demoUrl(): string {
  if (chromeApi?.runtime?.id && chromeApi.runtime.getURL) return chromeApi.runtime.getURL("demo/index.html");
  return new URL("../../demo/index.html", location.href).href;
}

$("open-demo").addEventListener("click", () => {
  const url = demoUrl();
  if (chromeApi?.tabs?.create) void chromeApi.tabs.create({ url });
  else window.open(url, "_blank", "noopener");
});

async function init(): Promise<void> {
  prefs = await loadPrefs();
  buildControls();
  render();
  await showStatus();
}

void init();
