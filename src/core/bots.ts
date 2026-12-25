/**
 * Bot detection for GitHub issue/PR comments.
 * Uses the "[bot]" login suffix, a DOM "Bot" badge, and a list of well-known
 * automation accounts (with or without the suffix).
 */

const KNOWN_BOTS = new Set(
  [
    "dependabot",
    "dependabot-preview",
    "renovate",
    "renovate-bot",
    "github-actions",
    "vercel",
    "netlify",
    "codecov",
    "codecov-commenter",
    "codecov-io",
    "sonarcloud",
    "sonarqubecloud",
    "stale",
    "claassistant",
    "cla-assistant",
    "mergify",
    "copilot",
    "copilot-pull-request-reviewer",
    "github-advanced-security",
    "snyk-bot",
    "imgbot",
    "allcontributors",
    "semantic-release-bot",
    "pre-commit-ci",
    "restyled-io",
    "changeset-bot",
    "pull",
    "socket-security",
    "coderabbitai",
    "sweep-ai",
    "deepsource-autofix",
    "gitpod-io",
    "codesandbox",
    "stackblitz",
    "netlify-bot",
    "vercel-bot",
  ].map((s) => s.toLowerCase()),
);

/** Normalize a login: trim, drop leading "@", lowercase. */
export function normalizeLogin(author: string): string {
  return author.trim().replace(/^@/, "").toLowerCase();
}

export function isKnownBotLogin(author: string): boolean {
  const login = normalizeLogin(author);
  if (!login) return false;
  if (KNOWN_BOTS.has(login)) return true;
  const stripped = login.replace(/\[bot\]$/, "");
  if (KNOWN_BOTS.has(stripped)) return true;
  // "app/dependabot" style
  const app = stripped.replace(/^app\//, "");
  return KNOWN_BOTS.has(app);
}

/**
 * @param author GitHub login (may include "[bot]")
 * @param botBadge true when the page shows a "Bot" badge next to the author
 */
export function isBotAuthor(author: string, botBadge = false): boolean {
  if (botBadge) return true;
  const login = normalizeLogin(author);
  if (!login) return false;
  if (login.endsWith("[bot]")) return true;
  if (login.startsWith("app/")) return true;
  return isKnownBotLogin(login);
}

export function knownBotLogins(): string[] {
  return [...KNOWN_BOTS].sort();
}
