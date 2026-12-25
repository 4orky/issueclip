// IssueClip MV3 content script. 100% local: no network calls.
import { mountIssueClip, type IssueClipHandle } from "./drawer";

export { mountIssueClip } from "./drawer";
export type { IssueClipHandle, MountOptions } from "./drawer";

declare global {
  interface Window {
    __issueclipContentLoaded?: boolean;
  }
}

function boot(): void {
  if (window.__issueclipContentLoaded) return;
  window.__issueclipContentLoaded = true;

  let handle: IssueClipHandle | null = null;
  let lastHref = location.href;
  let scheduled = 0;

  const schedule = () => {
    if (scheduled) return;
    scheduled = window.setTimeout(() => {
      scheduled = 0;
      if (!handle) handle = mountIssueClip(document);
      else handle.refresh();
    }, 150);
  };

  handle = mountIssueClip(document);

  // GitHub navigates with Turbo / soft navigation; watch DOM + URL changes.
  const observer = new MutationObserver((records) => {
    // Ignore mutations that only touch our own host.
    if (records.every((r) => (r.target as Element).id === "issueclip-host" || (r.target as Node).parentNode === null)) return;
    schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  for (const ev of ["turbo:load", "turbo:render", "pjax:end", "soft-nav:end", "popstate"]) {
    document.addEventListener(ev, schedule);
    window.addEventListener(ev, schedule);
  }

  window.setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      schedule();
    }
  }, 800);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
