import { mountIssueClip, type IssueClipHandle } from "../src/content/drawer";
import { demoSecrets, issueThread, prThread, type DemoThread } from "./data";

type Mode = "issue" | "pr";
type Theme = "light" | "dark";

const app = document.getElementById("app")!;
const secrets = demoSecrets();
let handle: IssueClipHandle | null = null;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Minimal markdown-ish rendering: fenced code, tables, headings, lists, paragraphs. */
function renderBody(src: string): HTMLElement {
  const box = h("div", { class: "md" });
  const lines = src.split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === "<details><summary>CI log: test (ubuntu-latest, node 22)</summary>") {
      const det = h("details", { class: "ci" });
      det.appendChild(h("summary", {}, "CI log: test (ubuntu-latest, node 22)"));
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i]!.trim() !== "</details>") {
        inner.push(lines[i]!);
        i++;
      }
      i++;
      det.appendChild(renderBody(inner.join("\n")));
      box.appendChild(det);
      continue;
    }
    if (line.startsWith("```")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) {
        buf.push(lines[i]!);
        i++;
      }
      i++;
      const pre = h("pre");
      pre.appendChild(h("code", {}, buf.join("\n")));
      box.appendChild(pre);
      continue;
    }
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) {
        const cells = lines[i]!.split("|").slice(1, -1).map((c) => c.trim());
        if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells);
        i++;
      }
      const table = h("table");
      rows.forEach((cells, ri) => {
        const tr = h("tr");
        for (const c of cells) tr.appendChild(h(ri === 0 ? "th" : "td", {}, c));
        table.appendChild(tr);
      });
      box.appendChild(table);
      continue;
    }
    if (/^#{1,4} /.test(line)) {
      box.appendChild(h("h3", {}, line.replace(/^#+ /, "")));
      i++;
      continue;
    }
    if (/^(?:\d+\.|-) /.test(line)) {
      const ordered = /^\d+\./.test(line);
      const list = h(ordered ? "ol" : "ul");
      while (i < lines.length && /^(?:\d+\.|-) /.test(lines[i]!)) {
        list.appendChild(h("li", {}, lines[i]!.replace(/^(?:\d+\.|-) /, "").replace(/`/g, "")));
        i++;
      }
      box.appendChild(list);
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(?:```|\||#{1,4} |\d+\. |- |<details)/.test(lines[i]!)) {
      para.push(lines[i]!);
      i++;
    }
    box.appendChild(h("p", {}, para.join(" ").replace(/`/g, "")));
  }
  return box;
}

function initials(name: string): string {
  return name.replace(/\[bot\]$/, "").slice(0, 2).toUpperCase();
}

function commentCard(c: DemoThread["comments"][number], isBody = false): HTMLElement {
  const card = h("article", { class: "comment" + (c.bot ? " is-bot" : "") });
  if (!isBody) {
    card.setAttribute("data-issueclip-comment", "");
    card.setAttribute("data-id", c.id);
    card.setAttribute("data-author", c.author);
    card.setAttribute("data-created", c.created);
    if (c.role) card.setAttribute("data-role", c.role);
    if (c.bot) card.setAttribute("data-bot", "true");
    if (c.review) card.setAttribute("data-review", "true");
    if (c.file) card.setAttribute("data-file", c.file);
  }
  const avatar = h("div", { class: "avatar" + (c.bot ? " bot" : "") }, initials(c.author));
  const panel = h("div", { class: "panel" });
  const hd = h("div", { class: "panel-head" });
  hd.appendChild(h("strong", isBody ? { "data-issueclip-author": "" } : { "data-issueclip-comment-author": "" }, c.author));
  if (c.bot) hd.appendChild(h("span", { class: "gh-badge" }, "Bot"));
  else if (c.role) hd.appendChild(h("span", { class: "gh-badge role" }, c.role));
  hd.appendChild(h("span", { class: "when" }, `commented on ${c.created.slice(0, 10)}`));
  if (c.file) hd.appendChild(h("code", { class: "file-ref" }, c.file));
  const bd = h("div", isBody ? { class: "panel-body", "data-issueclip-body": "" } : { class: "panel-body", "data-issueclip-comment-body": "" });
  bd.appendChild(renderBody(c.body));
  panel.append(hd, bd);
  card.append(avatar, panel);
  return card;
}

function render(mode: Mode): void {
  const t = mode === "pr" ? prThread(secrets) : issueThread(secrets);
  app.replaceChildren();

  const top = h("div", { class: "gh-top" });
  const brand = h("div", { class: "gh-brand" });
  brand.append(h("span", { class: "gh-logo", "aria-hidden": "true" }), h("span", {}, t.repo.split("/")[0]!), h("span", { class: "slash" }, "/"), h("strong", {}, t.repo.split("/")[1]!));
  top.appendChild(brand);
  app.appendChild(top);

  const root = h("div", {
    class: "thread",
    "data-issueclip-thread": "",
    "data-kind": t.kind,
    "data-repo": t.repo,
    "data-number": String(t.number),
    "data-state": t.state,
    "data-url": t.url,
  });

  const header = h("header", { class: "thread-head" });
  const h1 = h("h1");
  h1.append(h("span", { "data-issueclip-title": "" }, t.title), h("span", { class: "num" }, ` #${t.number}`));
  const meta = h("div", { class: "thread-meta" });
  meta.appendChild(h("span", { class: "state " + t.state, "data-issueclip-state": "" }, t.kind === "pr" ? "Open" : "Open"));
  const m2 = h("span");
  m2.append(h("strong", {}, t.author), document.createTextNode(` opened this ${t.kind === "pr" ? "pull request" : "issue"} on ${t.created.slice(0, 10)} · ${t.comments.length} comments`));
  meta.appendChild(m2);
  header.append(h1, meta);
  root.appendChild(header);

  const layout = h("div", { class: "layout" });
  const timeline = h("div", { class: "timeline" });
  timeline.appendChild(commentCard({ id: "body", author: t.author, role: t.kind === "pr" ? "Maintainer" : "Author", created: t.created, body: t.body }, true));
  for (const c of t.comments) timeline.appendChild(commentCard(c));
  layout.appendChild(timeline);

  const side = h("aside", { class: "side" });
  side.appendChild(h("div", { class: "side-label" }, "Labels"));
  const labels = h("div", { class: "labels" });
  for (const l of t.labels) labels.appendChild(h("span", { class: "lbl lbl-" + l, "data-issueclip-label": "" }, l));
  side.appendChild(labels);
  if (t.diffFiles) {
    side.appendChild(h("div", { class: "side-label" }, `Files changed · ${t.diffFiles.length}`));
    const files = h("ul", { class: "files" });
    for (const f of t.diffFiles) {
      const li = h("li", { "data-issueclip-diff-file": "", "data-path": f.path, "data-additions": String(f.additions), "data-deletions": String(f.deletions) });
      li.appendChild(h("span", { class: "fpath" }, f.path));
      const st = h("span", { class: "stat" });
      st.append(h("span", { class: "add" }, `+${f.additions}`), document.createTextNode(" "), h("span", { class: "del" }, `−${f.deletions}`));
      li.appendChild(st);
      if (f.patch) li.appendChild(h("pre", { "data-issueclip-patch": "", hidden: "" }, f.patch));
      files.appendChild(li);
    }
    side.appendChild(files);
  }
  side.appendChild(h("div", { class: "side-label" }, "Participants"));
  const parts = Array.from(new Set([t.author, ...t.comments.filter((c) => !c.bot).map((c) => c.author)]));
  side.appendChild(h("div", { class: "participants" }, parts.join(", ")));
  layout.appendChild(side);
  root.appendChild(layout);
  app.appendChild(root);

  document.title = `${t.title} · ${t.kind === "pr" ? "Pull Request" : "Issue"} #${t.number} · ${t.repo}`;
}

function setPressed(attr: string, value: string): void {
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>(`[${attr}]`))) {
    b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
  }
}

let mode: Mode = (new URLSearchParams(location.search).get("mode") === "pr" ? "pr" : "issue");
let theme: Theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";

function applyTheme(): void {
  document.documentElement.setAttribute("data-color-mode", theme);
  document.documentElement.setAttribute("data-issueclip-theme", theme);
  setPressed("data-theme-btn", theme);
}

function switchMode(next: Mode): void {
  mode = next;
  setPressed("data-mode", mode);
  const wasOpen = !!document.getElementById("issueclip-host")?.shadowRoot?.querySelector(".drawer.open");
  render(mode);
  if (!handle) handle = mountIssueClip(document);
  else handle.refresh();
  if (wasOpen) handle.open();
}

for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-mode]"))) {
  b.addEventListener("click", () => switchMode(b.dataset.mode === "pr" ? "pr" : "issue"));
}
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-theme-btn]"))) {
  b.addEventListener("click", () => {
    theme = b.dataset.themeBtn === "dark" ? "dark" : "light";
    applyTheme();
  });
}

applyTheme();
setPressed("data-mode", mode);
render(mode);
handle = mountIssueClip(document);
