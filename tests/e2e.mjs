#!/usr/bin/env node
/**
 * Headless Chromium E2E for the IssueClip offline demo playground.
 * Serves dist/ on an ephemeral port, drives Chrome over the DevTools protocol.
 * Browser binary: CHROME_PATH or BROWSER_PATH, otherwise common install locations.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const ASSETS = path.join(ROOT, "docs", "assets");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? " — " + detail : ""}`);
  }
}

function which(cmd) {
  if (cmd.includes("/") || cmd.includes("\\") || /^[A-Za-z]:/.test(cmd)) return fs.existsSync(cmd) ? cmd : null;
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    const full = path.join(dir, cmd);
    try { if (fs.existsSync(full)) return full; } catch {}
  }
  return null;
}

function resolveBrowser() {
  const list = [process.env.CHROME_PATH, process.env.BROWSER_PATH].filter(Boolean);
  list.push("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome");
  if (process.platform === "darwin") list.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  if (process.platform === "win32") {
    for (const base of [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean)) {
      list.push(path.join(base, "Google/Chrome/Application/chrome.exe"), path.join(base, "Microsoft/Edge/Application/msedge.exe"));
    }
  }
  for (const c of list) {
    const f = which(c);
    if (f) return f;
  }
  throw new Error("No Chrome/Chromium found. Set CHROME_PATH or BROWSER_PATH.");
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml" };

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(DIST, p);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function launch() {
  const browser = resolveBrowser();
  const port = 9500 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "issueclip-e2e-"));
  const chrome = spawn(browser, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--no-first-run", "--disable-extensions", "--user-data-dir=" + profile,
    "--remote-debugging-port=" + port, "--window-size=1440,900", "about:blank",
  ], { stdio: "ignore" });
  let targets;
  for (let i = 0; i < 80; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === "page")) break; } catch {}
    await sleep(250);
  }
  const page = targets && targets.find((t) => t.type === "page");
  if (!page) throw new Error("Browser did not expose a page: " + browser);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const errors = [];
  const requests = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errors.push("uncaught: " + (e.exception?.description || e.text)); }
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error: " + d.params.args.map((a) => a.value ?? a.description).join(" "));
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push("log: " + d.params.entry.text + " " + (d.params.entry.url || ""));
    if (d.method === "Network.requestWillBeSent") requests.push(d.params.request.url);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable"); await send("Log.enable");
  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) return { __exc: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
    return r.result?.result?.value;
  };
  const viewport = (w, h, scale = 1) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  const goto = async (url) => { await send("Page.navigate", { url }); await sleep(900); };
  const shot = async (file) => { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); fs.writeFileSync(file, Buffer.from(r.result.data, "base64")); };
  const key = async (k, code, vk) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
  };
  const close = () => { try { ws.close(); } catch {} chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} };
  return { send, ev, goto, viewport, shot, key, close, errors, requests, browser };
}

// Helpers evaluated in the page. Shadow DOM piercing.
const SR = "document.getElementById('issueclip-host').shadowRoot";
const q = (sel) => `${SR}.querySelector(${JSON.stringify(sel)})`;

async function main() {
  if (!fs.existsSync(path.join(DIST, "demo", "index.html"))) throw new Error("dist/demo/index.html missing — run npm run build first");
  fs.mkdirSync(ASSETS, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch();
  console.log(`Browser: ${b.browser}\nServing: ${base}`);
  try {
    await b.viewport(1440, 900, 2);
    await b.send("Browser.grantPermissions", { origin: base, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] }).catch(() => {});
    await b.goto(base + "/demo/index.html");

    console.log("\n1. Trigger + drawer");
    const trig = await b.ev(`(() => { const t = ${q('[data-testid="issueclip-trigger"]')}; if (!t) return null; const r = t.getBoundingClientRect(); return { hidden: t.hidden, text: t.textContent, w: r.width, h: r.height, right: r.right }; })()`);
    check("trigger button rendered", !!trig && !trig.hidden, JSON.stringify(trig));
    check("trigger shows thread badge", !!trig && /Issue #418/.test(trig.text), trig && trig.text);
    const hostShadow = await b.ev(`document.getElementById('issueclip-host')?.shadowRoot?.mode ?? null`);
    check("UI lives in an open Shadow DOM", hostShadow === "open", String(hostShadow));
    await b.ev(`${q('[data-testid="issueclip-trigger"]')}.click()`);
    await sleep(500);
    const drawer = await b.ev(`(() => { const d = ${q('[data-testid="issueclip-drawer"]')}; const r = d.getBoundingClientRect(); return { open: d.classList.contains('open'), w: Math.round(r.width), right: Math.round(r.right), kind: ${q('[data-testid="issueclip-kind"]')}.textContent, repo: ${q('.repo')}.textContent, theme: ${q('.ic-root')}.getAttribute('data-theme') }; })()`);
    check("drawer opens", drawer.open, JSON.stringify(drawer));
    check("drawer is ~440px wide on the right", Math.abs(drawer.w - 440) <= 1 && drawer.right === 1440, JSON.stringify(drawer));
    check("drawer header shows Issue #418 · acme-lab/edge-cache", drawer.kind === "Issue #418" && drawer.repo === "acme-lab/edge-cache", JSON.stringify(drawer));
    check("light theme applied", drawer.theme === "light", drawer.theme);

    console.log("\n2. Extraction, bot filtering, log collapsing");
    const r2 = await b.ev(`(() => ({
      bots: ${q('[data-testid="issueclip-meta-excludeBots"]')}.textContent,
      preview: ${q('[data-testid="issueclip-preview"]')}.textContent,
      rows: ${SR}.querySelectorAll('[data-comment-id]').length,
      botRows: ${SR}.querySelectorAll('.tag.bot').length,
    }))()`);
    const botN = Number((r2.bots.match(/(\d+)/) || [])[1] || 0);
    check("bot comments filtered >= 2", botN >= 2, r2.bots);
    check("bot comments hidden from picker while filtered", r2.botRows === 0 && r2.rows >= 6, `rows=${r2.rows} botRows=${r2.botRows}`);
    check("bot comment text absent from preview", !/Dependabot couldn't find|Nightly regression run/.test(r2.preview));
    check("long CI log collapsed", /collapsed|omitted/i.test(r2.preview) && !r2.preview.includes("shard-15.test.ts"), r2.preview.slice(0, 0));
    check("preview contains issue title", r2.preview.startsWith("# Issue #418: Connection pool exhausted"));
    const logMarker = (r2.preview.match(/\[[^\]\n]*(?:collapsed|omitted)[^\]\n]*\]/i) || [""])[0];
    console.log("    log marker: " + logMarker);

    console.log("\n3. Secret redaction");
    const secrets = await b.ev(`(() => {
      const page = document.body.innerText + document.body.textContent;
      return { page };
    })()`);
    const gh = ["ghp", "_", "DemoFake", "0123456789", "abcdefghij", "KLMNOP"].join("");
    const pgPass = ["DemoFake", "DbPass77"].join("");
    const jwtSig = "demoFakeSig0123456789";
    check("demo page really contains synthetic GitHub token", secrets.page.includes(gh));
    check("demo page really contains synthetic DB password", secrets.page.includes(pgPass));
    const r3 = await b.ev(`(() => ({ meta: ${q('[data-testid="issueclip-meta-redactSecrets"]')}.textContent, detail: ${q('[data-testid="issueclip-redactions"]')}.textContent, preview: ${q('[data-testid="issueclip-preview"]')}.textContent }))()`);
    const redN = Number((r3.meta.match(/(\d+)/) || [])[1] || 0);
    check("redactions >= 2", redN >= 2, r3.meta);
    check("preview contains redaction placeholders", /\[REDACTED_[A-Z_]+_\d+\]/.test(r3.preview));
    check("raw GitHub token absent from preview", !r3.preview.includes(gh));
    check("raw DB password absent from preview", !r3.preview.includes(pgPass));
    check("raw JWT signature absent from preview", !r3.preview.includes(jwtSig));
    check("redaction breakdown lists kinds", /GitHub Token/.test(r3.detail) && /DB URI/.test(r3.detail), r3.detail);

    console.log("\n4. Comment picker");
    const before = await b.ev(`Number(${q('[data-testid="issueclip-preview"]')}.getAttribute('data-kept'))`);
    const target = await b.ev(`(() => { const li = ${q('[data-comment-id="c7"]')}; li.querySelector('input').click(); return li.textContent; })()`);
    await sleep(200);
    const after = await b.ev(`(() => ({ kept: Number(${q('[data-testid="issueclip-preview"]')}.getAttribute('data-kept')), preview: ${q('[data-testid="issueclip-preview"]')}.textContent, count: ${q('[data-testid="issueclip-comment-count"]')}.textContent }))()`);
    check("unchecking a comment lowers keptCommentCount by 1", after.kept === before - 1, `${before} -> ${after.kept}`);
    check("unchecked comment removed from preview", !after.preview.includes("stale reads go up"), target.slice(0, 40));
    await b.ev(`${q('[data-comment-id="c7"]')} && ${q('[data-comment-id="c7"]')}.querySelector('input').click()`);
    await sleep(150);
    const restored = await b.ev(`Number(${q('[data-testid="issueclip-preview"]')}.getAttribute('data-kept'))`);
    check("re-checking restores the comment", restored === before, `${restored}`);
    await b.ev(`${q('[data-testid="issueclip-select-core"]')}.click()`);
    await sleep(150);
    const core = await b.ev(`${q('[data-testid="issueclip-preview"]')}.textContent`);
    check("仅核心 drops short acknowledgements", !/\nThanks!/.test(core));
    await b.ev(`${q('[data-testid="issueclip-select-all"]')}.click()`);
    await sleep(150);

    await b.shot(path.join(ASSETS, "demo-drawer.png"));

    console.log("\n5. Token budget trimming");
    const tokBefore = await b.ev(`Number(${q('[data-testid="issueclip-tokens"]')}.textContent.replace(/,/g, ""))`);
    await b.ev(`${q('[data-testid="issueclip-toggle-excludeBots"]')}.click()`);
    await sleep(200);
    let budgetUsed = null;
    for (const bud of [4000, 2000, 1000, 500]) {
      // choose the largest preset that trims; fall back to a custom budget via direct option if none
      if (bud === 2000) break;
      await b.ev(`${q('[data-testid="issueclip-budget-' + bud + '"]')}.click()`);
      await sleep(200);
      const t = await b.ev(`${q('[data-testid="issueclip-preview"]')}.getAttribute('data-trimmed')`);
      if (t === "true") { budgetUsed = bud; break; }
    }
    const r5 = await b.ev(`(() => ({ trimmed: ${q('[data-testid="issueclip-preview"]')}.getAttribute('data-trimmed'), note: ${q('[data-testid="issueclip-budget-note"]')}.textContent, barClass: ${q('.bar')}.className, width: ${q('.bar > i')}.style.width, tokens: ${q('[data-testid="issueclip-tokens"]')}.textContent, pressed: ${q('[data-testid="issueclip-budget-4000"]')}.getAttribute('aria-pressed'), botRows: ${SR}.querySelectorAll('.tag.bot').length }))()`);
    check("including bots shows BOT tags in picker", r5.botRows >= 2, String(r5.botRows));
    check("4k budget trims the clip (trimmed === true)", budgetUsed === 4000 && r5.trimmed === "true", JSON.stringify({ budgetUsed, ...r5, tokBefore }));
    check("trim note explains omitted middle comments", /裁剪/.test(r5.note), r5.note);
    check("progress bar marked trimmed", /trimmed/.test(r5.barClass), r5.barClass);
    check("4k pill pressed", r5.pressed === "true");

    console.log("\n6. Markdown / XML");
    await b.ev(`${q('[data-testid="issueclip-format-xml"]')}.click()`);
    await sleep(200);
    const xml = await b.ev(`(() => ({ p: ${q('[data-testid="issueclip-preview"]')}.textContent, dl: ${q('[data-testid="issueclip-download"]')}.textContent }))()`);
    check("XML preview starts with <github_thread", xml.p.startsWith("<github_thread "), xml.p.slice(0, 60));
    check("XML preview has comment tags", xml.p.includes("<comment "));
    check("download label switches to .xml", xml.dl.includes(".xml"), xml.dl);

    console.log("\n7. Copy");
    const pt = await b.ev(`(() => { const r = ${q('[data-testid="issueclip-copy"]')}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await b.send("Page.bringToFront");
    await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await sleep(500);
    const cp = await b.ev(`(async () => { const h = document.getElementById('issueclip-host'); let clip = null; try { clip = await navigator.clipboard.readText(); } catch (e) { clip = 'ERR:' + e.message; } return { ok: h.getAttribute('data-copy-ok'), last: h.getAttribute('data-last-copied'), preview: ${q('[data-testid="issueclip-preview"]')}.textContent, label: ${q('[data-testid="issueclip-copy"]')}.textContent, clip }; })()`);
    check("copy reports success", cp.ok === "true", String(cp.ok));
    check("copied text equals preview output", cp.last === cp.preview && cp.last.length > 0);
    check("system clipboard holds the clipped output", typeof cp.clip === "string" && cp.clip.replace(/\r\n/g, "\n") === cp.preview, String(cp.clip).slice(0, 80));
    check("copy button shows 已复制 · N tokens", /^已复制 · [\d,]+ tokens$/.test(cp.label), cp.label);


    console.log("\n8. Esc, PR mode, dark mode");
    await b.key("Escape", "Escape", 27);
    await sleep(400);
    const closed = await b.ev(`(() => ({ open: ${q('[data-testid="issueclip-drawer"]')}.classList.contains('open'), trig: ${q('[data-testid="issueclip-trigger"]')}.hidden }))()`);
    check("Esc closes the drawer and restores trigger", !closed.open && !closed.trig, JSON.stringify(closed));

    await b.ev(`document.querySelector('[data-testid="demo-mode-pr"]').click()`);
    await sleep(400);
    await b.ev(`document.querySelector('[data-testid="demo-theme-dark"]').click()`);
    await sleep(300);
    const prTrig = await b.ev(`${q('[data-testid="issueclip-trigger"]')}.textContent`);
    check("PR mode updates trigger badge", /PR #422/.test(prTrig), prTrig);
    await b.ev(`${q('[data-testid="issueclip-trigger"]')}.click()`);
    await sleep(500);
    const pr = await b.ev(`(() => ({ kind: ${q('[data-testid="issueclip-kind"]')}.textContent, theme: ${q('.ic-root')}.getAttribute('data-theme'), diffHidden: ${q('[data-testid="issueclip-toggle-includeDiffSummary"]')}.closest('label').hidden, preview: ${q('[data-testid="issueclip-preview"]')}.textContent, bg: getComputedStyle(${q('.drawer')}).backgroundColor }))()`);
    check("drawer shows PR #422", pr.kind === "PR #422", pr.kind);
    check("dark theme applied to drawer", pr.theme === "dark", pr.theme);
    check("drawer background is dark", pr.bg === "rgb(20, 20, 19)", pr.bg);
    check("diff summary toggle visible for PR", pr.diffHidden === false);
    check("PR diff summary present in output", /src\/pool\/invalidation-factory\.ts/.test(pr.preview));
    const openai = ["sk", "-", "proj", "-", "DemoFake", "Key0123456789", "abcdefghijkl"].join("");
    check("PR synthetic OpenAI-style key redacted", !pr.preview.includes(openai) && /REDACTED_(OPENAI_KEY|ENV_SECRET)/.test(pr.preview), pr.preview);

    // narrow viewport
    await b.viewport(390, 844, 2);
    await sleep(300);
    const narrow = await b.ev(`Math.round(${q('[data-testid="issueclip-drawer"]')}.getBoundingClientRect().width)`);
    check("drawer fits a 390px viewport", narrow <= 390, String(narrow));
    await b.viewport(1440, 900, 2);

    // Screenshot 2: dark mode, PR, 4k budget trimmed, XML, copied confirmation.
    await b.ev("document.querySelector('[data-testid=demo-mode-issue]').click()");
    await sleep(400);
    const reopen = await b.ev(q('[data-testid="issueclip-drawer"]') + ".classList.contains('open')");
    if (!reopen) { await b.ev(q('[data-testid="issueclip-trigger"]') + ".click()"); await sleep(500); }
    await b.ev(`${q('[data-testid="issueclip-budget-4000"]')}.click()`);
    await sleep(200);
    await b.ev(`${q('[data-testid="issueclip-format-xml"]')}.click()`);
    await sleep(200);
    const pt2 = await b.ev(`(() => { const r = ${q('[data-testid="issueclip-copy"]')}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt2.x, y: pt2.y, button: "left", clickCount: 1 });
    await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt2.x, y: pt2.y, button: "left", clickCount: 1 });
    await sleep(400);
    const shot2 = await b.ev(`(() => ({ label: ${q('[data-testid="issueclip-copy"]')}.textContent, trimmed: ${q('[data-testid="issueclip-preview"]')}.getAttribute('data-trimmed'), theme: ${q('.ic-root')}.getAttribute('data-theme'), triggerVisible: getComputedStyle(${q('.trigger')}).display }))()`);
    check("screenshot 2 state: dark + trimmed + copied confirmation", shot2.theme === "dark" && shot2.trimmed === "true" && /^已复制/.test(shot2.label), JSON.stringify(shot2));
    check("trigger is hidden while drawer is open", shot2.triggerVisible === "none", JSON.stringify(shot2));
    await b.shot(path.join(ASSETS, "demo-trimmed.png"));

    console.log("\n9. Popup");
    await b.goto(base + "/src/popup/index.html");
    const pop = await b.ev(`(() => ({ w: document.body.getBoundingClientRect().width, title: document.querySelector('h1')?.textContent, toggles: document.querySelectorAll('#toggles input').length, pills: document.querySelectorAll('#budgets button').length }))()`);
    check("popup renders at 340px with preferences", pop.w === 340 && pop.title === "IssueClip" && pop.toggles === 5 && pop.pills === 5, JSON.stringify(pop));
    await b.ev(`document.querySelector('[data-testid="popup-format-xml"]').click()`);
    await sleep(200);
    const saved = await b.ev(`(async () => ({ saved: document.getElementById('saved').textContent, stored: localStorage.getItem('issueclip.prefs') }))()`);
    check("popup saves preference and shows 已保存", saved.saved === "已保存" && /"format":"xml"/.test(saved.stored || ""), JSON.stringify(saved));

    console.log("\n10. Errors & network");
    const external = b.requests.filter((u) => !u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:"));
    check("no external network requests", external.length === 0, external.join(", "));
    check("no console or page errors", b.errors.length === 0, b.errors.join(" | "));
  } finally {
    b.close();
    server.close();
  }
  console.log(`\nE2E: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
