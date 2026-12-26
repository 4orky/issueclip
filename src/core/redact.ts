import type { ExtractedThread, RedactionFinding } from "./types";

/**
 * Deterministic, local secret redaction.
 *
 * Each distinct secret value of a kind gets a stable placeholder
 * `[REDACTED_<KIND>_<n>]`, numbered in order of first appearance across the
 * whole thread (title, body, comments, diff patches). The input is never mutated.
 */

export interface RedactionResult {
  text: string;
  findings: RedactionFinding[];
}

interface Rule {
  kind: string;
  re: RegExp;
  /**
   * Return the secret substring to replace, or null to skip this match.
   * `groups` are the capture groups.
   */
  pick: (match: RegExpExecArray) => { secret: string; start: number } | null;
}

const PLACEHOLDER_RE = /^\[REDACTED_[A-Z0-9_]+_\d+\]$/;

function whole(kind: string, re: RegExp): Rule {
  return {
    kind,
    re,
    pick: (m) => ({ secret: m[0], start: m.index }),
  };
}

/** Replace only a captured group. */
function group(kind: string, re: RegExp, groupIndex: number, accept?: (secret: string) => boolean): Rule {
  return {
    kind,
    re,
    pick: (m) => {
      const secret = m[groupIndex];
      if (secret === undefined || secret.length === 0) return null;
      if (accept && !accept(secret)) return null;
      // Use the exact capture position. Searching for the secret text with
      // indexOf would pick the username when username and password are identical
      // (e.g. postgres://demo_user:demo_user@host), leaving the password exposed.
      const prefixLen = groupOffset(m, groupIndex);
      if (prefixLen < 0) return null;
      return { secret, start: m.index + prefixLen };
    },
  };
}

function groupOffset(m: RegExpExecArray, groupIndex: number): number {
  // Rules that capture a group use the `d` flag, so indices are available.
  const withIndices = m as RegExpExecArray & { indices?: Array<[number, number] | undefined> };
  const idx = withIndices.indices?.[groupIndex];
  if (idx) return idx[0] - m.index;
  return -1;
}

function looksLikePlaceholder(value: string): boolean {
  return PLACEHOLDER_RE.test(value) || value.startsWith("[REDACTED_");
}

function envValueOk(value: string): boolean {
  if (value.length < 6) return false;
  if (looksLikePlaceholder(value)) return false;
  if (/^\$\{?[A-Za-z_]/.test(value)) return false; // $VAR or ${VAR}
  if (/^(true|false|null|undefined|changeme|example|placeholder|your[_-]?.*|xxx+|\*+)$/i.test(value)) return false;
  if (/^[<\[{]/.test(value)) return false;
  return true;
}

function bearerOk(value: string): boolean {
  if (value.length < 16) return false;
  if (looksLikePlaceholder(value)) return false;
  // Avoid matching ordinary words used as examples.
  if (/^(token|your|example|placeholder)/i.test(value)) return false;
  return true;
}

// Rules are applied in order. More specific prefixes come before generic ones.
const RULES: Rule[] = [
  // PEM private keys (common in pasted logs)
  whole(
    "PRIVATE_KEY",
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g,
  ),
  // Anthropic before generic OpenAI, because Anthropic keys start with sk-ant-
  whole("ANTHROPIC_KEY", /\bsk-ant-[A-Za-z0-9_\-]{20,}/g),
  whole("OPENAI_KEY", /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_\-]{20,}/g),
  whole("GITHUB_TOKEN", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g),
  whole("GITHUB_TOKEN", /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g),
  whole("GOOGLE_API_KEY", /\bAIza[0-9A-Za-z_\-]{20,}\b/g),
  whole("XAI_KEY", /\bxai-[A-Za-z0-9_\-]{20,}\b/g),
  whole("AWS_ACCESS_KEY", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g),
  whole("SLACK_TOKEN", /\bxox[baprs]-[A-Za-z0-9\-]{10,}\b/g),
  whole("JWT", /\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\b/g),
  // Credentials embedded in DB / service URIs: redact the password only.
  group(
    "DB_PASSWORD",
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^\s:/@]+:([^\s/@]+)@/gid,
    1,
    (s) => s.length >= 1 && !looksLikePlaceholder(s) && !/^\$/.test(s),
  ),
  group(
    "BEARER_TOKEN",
    /\bBearer\s+([A-Za-z0-9\-._~+/=]{16,})/gdi,
    1,
    bearerOk,
  ),
  // .env style assignments. Redact the value, keep the key name.
  group(
    "ENV_SECRET",
    /(?:^|[\s"'`])((?:export\s+)?[A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"'`#]+))/gim,
    // handled specially below
    2,
  ),
];

// The env rule needs to pick whichever quoting group matched. Patch its pick.
{
  const envRule = RULES[RULES.length - 1]!;
  envRule.pick = (m) => {
    const keyName = m[1] ?? "";
    if (!/(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY|AUTH)/i.test(keyName)) return null;
    const value = m[2] ?? m[3] ?? m[4];
    if (value === undefined || !envValueOk(value)) return null;
    const rel = m[0].lastIndexOf(value);
    if (rel < 0) return null;
    return { secret: value, start: m.index + rel };
  };
}

interface Hit {
  start: number;
  end: number;
  kind: string;
  secret: string;
}

function collectHits(text: string): Hit[] {
  const hits: Hit[] = [];
  const overlaps = (start: number, end: number) =>
    hits.some((h) => start < h.end && end > h.start);

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text)) !== null) {
      if (m[0].length === 0) {
        rule.re.lastIndex++;
        continue;
      }
      const picked = rule.pick(m);
      if (!picked) continue;
      const start = picked.start;
      const end = start + picked.secret.length;
      if (start < 0 || end > text.length) continue;
      if (looksLikePlaceholder(picked.secret)) continue;
      if (overlaps(start, end)) continue;
      hits.push({ start, end, kind: rule.kind, secret: picked.secret });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  return hits;
}

export class Redactor {
  private counters = new Map<string, number>();
  private assigned = new Map<string, string>();
  private counts = new Map<string, { kind: string; count: number }>();

  redact(text: string): string {
    if (!text) return text;
    const hits = collectHits(text);
    if (hits.length === 0) return text;
    let out = "";
    let cursor = 0;
    for (const hit of hits) {
      const placeholder = this.placeholderFor(hit.kind, hit.secret);
      out += text.slice(cursor, hit.start) + placeholder;
      cursor = hit.end;
      const rec = this.counts.get(placeholder);
      if (rec) rec.count += 1;
      else this.counts.set(placeholder, { kind: hit.kind, count: 1 });
    }
    out += text.slice(cursor);
    return out;
  }

  private placeholderFor(kind: string, secret: string): string {
    const key = kind + "\0" + secret;
    const existing = this.assigned.get(key);
    if (existing) return existing;
    const n = (this.counters.get(kind) ?? 0) + 1;
    this.counters.set(kind, n);
    const placeholder = `[REDACTED_${kind}_${n}]`;
    this.assigned.set(key, placeholder);
    return placeholder;
  }

  findings(): RedactionFinding[] {
    return [...this.counts.entries()].map(([placeholder, rec]) => ({
      kind: rec.kind,
      count: rec.count,
      placeholder,
    }));
  }
}

export function redactText(text: string): RedactionResult {
  const r = new Redactor();
  const out = r.redact(text);
  return { text: out, findings: r.findings() };
}

function redactOptional(r: Redactor, value: string | undefined): string | undefined {
  return value === undefined ? undefined : r.redact(value);
}

/**
 * Redact every string field of a thread that can end up in Markdown or XML
 * output: title, URL, repository, state, author, timestamps, labels, body,
 * comment ids/authors/roles/paths/bodies, and changed-file paths and patches.
 * Mutates `thread` in place; callers pass a copy.
 */
export function redactThreadFields(thread: ExtractedThread, r: Redactor): void {
  thread.title = r.redact(thread.title);
  thread.url = r.redact(thread.url);
  thread.repo = r.redact(thread.repo);
  thread.state = r.redact(thread.state);
  thread.author = r.redact(thread.author);
  thread.createdAt = r.redact(thread.createdAt);
  thread.labels = thread.labels.map((label) => r.redact(label));
  thread.body = r.redact(thread.body);
  for (const c of thread.comments) {
    c.id = r.redact(c.id);
    c.author = r.redact(c.author);
    const role = redactOptional(r, c.authorRole);
    if (role !== undefined) c.authorRole = role;
    c.createdAt = r.redact(c.createdAt);
    const filePath = redactOptional(r, c.filePath);
    if (filePath !== undefined) c.filePath = filePath;
    c.body = r.redact(c.body);
  }
  if (thread.diffFiles) {
    for (const f of thread.diffFiles) {
      f.path = r.redact(f.path);
      if (f.patch !== undefined) f.patch = r.redact(f.patch);
    }
  }
}

/** Return a deep-copied thread with secrets replaced. The input is not mutated. */
export function redactThread(thread: ExtractedThread): { thread: ExtractedThread; findings: RedactionFinding[] } {
  const copy = structuredClone(thread);
  const r = new Redactor();
  redactThreadFields(copy, r);
  return { thread: copy, findings: r.findings() };
}
