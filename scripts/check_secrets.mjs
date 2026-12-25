#!/usr/bin/env node
/**
 * Scan tracked files for accidentally committed credentials.
 * Patterns require a realistic secret body, so documentation that merely
 * names a prefix (for example "sk-") does not fail the check.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PATTERNS = [
  { name: "OpenAI-style key", re: /\bsk-(?:proj-|svcacct-|admin-|ant-)?[A-Za-z0-9_\-]{20,}/g },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: "GitHub fine-grained token", re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_\-]{30,}\b/g },
  { name: "xAI key", re: /\bxai-[A-Za-z0-9_\-]{20,}\b/g },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9\-]{10,}\b/g },
  { name: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g },
];

const SKIP = /(?:^|\/)(?:package-lock\.json|node_modules|dist|coverage)(?:\/|$)/;

function trackedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

const files = trackedFiles();
let hits = 0;
for (const file of files) {
  if (SKIP.test(file)) continue;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (text.includes("\0")) continue;
  const lines = text.split(/\n/);
  lines.forEach((line, i) => {
    for (const p of PATTERNS) {
      p.re.lastIndex = 0;
      if (p.re.test(line)) {
        hits++;
        console.error(`${file}:${i + 1}: possible ${p.name}`);
      }
    }
  });
}

if (hits > 0) {
  console.error(`Secret check failed: ${hits} finding(s) in ${files.length} tracked file(s).`);
  process.exit(1);
}
console.log(`Secret check passed: scanned ${files.length} tracked file(s).`);
