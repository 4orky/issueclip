/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { extractGitHubThread } from "../../src/core/extractor";

describe("DOM extraction", () => {
  it("reads the data-issueclip contract for an issue", () => {
    document.body.innerHTML = `
      <article data-issueclip-thread data-kind="issue" data-repo="acme/demo" data-number="3" data-state="open">
        <h1 data-issueclip-title>Login fails</h1>
        <span data-issueclip-author>alice</span>
        <time data-issueclip-created datetime="2026-03-01T10:00:00Z"></time>
        <span data-issueclip-label>bug</span>
        <div data-issueclip-body><p>Cannot log in.</p><p>Second paragraph.</p></div>
        <div data-issueclip-comment data-id="c1" data-author="bob" data-role="Member" data-created="2026-03-02T10:00:00Z">
          <div data-issueclip-comment-body>Confirmed.</div>
        </div>
        <div data-issueclip-comment data-id="c2" data-author="dependabot[bot]" data-bot="true" data-selected="false">
          <div data-issueclip-comment-body>Automated note.</div>
        </div>
      </article>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/issues/3");
    expect(thread).not.toBeNull();
    expect(thread!.kind).toBe("issue");
    expect(thread!.repo).toBe("acme/demo");
    expect(thread!.number).toBe(3);
    expect(thread!.title).toBe("Login fails");
    expect(thread!.author).toBe("alice");
    expect(thread!.state).toBe("open");
    expect(thread!.labels).toEqual(["bug"]);
    expect(thread!.body).toContain("Cannot log in.");
    expect(thread!.body).toContain("Second paragraph.");
    expect(thread!.comments).toHaveLength(2);
    expect(thread!.comments[0]!.authorRole).toBe("Member");
    expect(thread!.comments[0]!.body).toBe("Confirmed.");
    expect(thread!.comments[1]!.isBot).toBe(true);
    expect(thread!.comments[1]!.selected).toBe(false);
  });

  it("reads annotated pull request diff files", () => {
    document.body.innerHTML = `
      <article data-issueclip-thread data-kind="pr" data-repo="acme/demo" data-number="9" data-state="merged">
        <h1 data-issueclip-title>Fix login</h1>
        <span data-issueclip-author>carol</span>
        <div data-issueclip-body>Patch description</div>
        <div data-issueclip-comment data-id="r1" data-author="dave" data-review="true" data-file="src/login.ts">
          <div data-issueclip-comment-body>Nit: rename this.</div>
        </div>
        <div data-issueclip-diff-file data-path="src/login.ts" data-additions="4" data-deletions="2">
          <pre data-issueclip-patch>+const ok = true;</pre>
        </div>
      </article>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/pull/9");
    expect(thread!.kind).toBe("pr");
    expect(thread!.number).toBe(9);
    expect(thread!.comments[0]!.isReviewComment).toBe(true);
    expect(thread!.comments[0]!.filePath).toBe("src/login.ts");
    expect(thread!.diffFiles).toEqual([
      { path: "src/login.ts", additions: 4, deletions: 2, patch: "+const ok = true;" },
    ]);
  });

  it("extracts a classic GitHub issue timeline", () => {
    document.body.innerHTML = `
      <h1><bdi class="js-issue-title">Timeline bug</bdi></h1>
      <div class="gh-header-meta"><a class="author">alice</a></div>
      <span class="State State--open" title="Status: Open">Open</span>
      <div class="js-issue-labels"><a class="IssueLabel" data-name="bug">bug</a></div>
      <div class="timeline-comment" id="issue-1">
        <a class="author">alice</a>
        <relative-time datetime="2026-04-01T00:00:00Z"></relative-time>
        <div class="comment-body"><p>Opening body text.</p></div>
      </div>
      <div class="timeline-comment" id="issuecomment-22">
        <a class="author">bob</a>
        <span class="timeline-comment-label">Member</span>
        <relative-time datetime="2026-04-02T00:00:00Z"></relative-time>
        <div class="comment-body"><p>A human comment.</p></div>
      </div>
      <div class="timeline-comment" id="issuecomment-23">
        <a class="author">github-actions[bot]</a>
        <span class="Label" title="Bot">Bot</span>
        <relative-time datetime="2026-04-03T00:00:00Z"></relative-time>
        <div class="comment-body"><p>CI finished.</p></div>
      </div>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/issues/15");
    expect(thread).not.toBeNull();
    expect(thread!.kind).toBe("issue");
    expect(thread!.repo).toBe("acme/demo");
    expect(thread!.number).toBe(15);
    expect(thread!.title).toBe("Timeline bug");
    expect(thread!.state.toLowerCase()).toContain("open");
    expect(thread!.author).toBe("alice");
    expect(thread!.createdAt).toBe("2026-04-01T00:00:00Z");
    expect(thread!.labels).toContain("bug");
    expect(thread!.body).toContain("Opening body text.");
    expect(thread!.comments).toHaveLength(2);
    expect(thread!.comments[0]!.id).toBe("issuecomment-22");
    expect(thread!.comments[0]!.authorRole).toBe("Member");
    expect(thread!.comments[1]!.isBot).toBe(true);
  });

  it("extracts a classic pull request with changed files", () => {
    document.body.innerHTML = `
      <h1><span class="js-issue-title">Add cache</span></h1>
      <span class="State">Open</span>
      <div class="timeline-comment" id="issue-9">
        <a class="author">erin</a>
        <relative-time datetime="2026-05-01T00:00:00Z"></relative-time>
        <div class="comment-body">Please review the cache.</div>
      </div>
      <div class="timeline-comment review-comment" id="discussion-1" data-path="src/cache.ts">
        <a class="author">frank</a>
        <div class="comment-body">Looks good.</div>
      </div>
      <div class="file" data-path="src/cache.ts">
        <div class="file-info"><a>src/cache.ts</a></div>
        <div class="diffstat" aria-label="5 additions &amp; 2 deletions">+5 -2</div>
      </div>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/pull/4");
    expect(thread!.kind).toBe("pr");
    expect(thread!.number).toBe(4);
    expect(thread!.title).toBe("Add cache");
    expect(thread!.author).toBe("erin");
    expect(thread!.body).toContain("Please review the cache.");
    expect(thread!.comments).toHaveLength(1);
    expect(thread!.comments[0]!.isReviewComment).toBe(true);
    expect(thread!.comments[0]!.filePath).toBe("src/cache.ts");
    expect(thread!.diffFiles?.[0]).toMatchObject({ path: "src/cache.ts", additions: 5, deletions: 2 });
  });

  it("returns null for an unrelated page", () => {
    document.body.innerHTML = "<main><p>Not an issue</p></main>";
    expect(extractGitHubThread(document, "https://github.com/acme/demo")).toBeNull();
  });

  it("reads the React issue view, including comments and label tokens", () => {
    document.body.innerHTML = `
      <h1 data-component="PH_Title"><bdi class="markdown-title" data-testid="issue-title">Pool exhausted</bdi></h1>
      <span data-testid="header-state" data-status="open">Open</span>
      <div data-testid="issue-labels"><a href="/acme/demo/issues?q=label%3Abug"><span>bug</span></a></div>
      <div data-testid="issue-body">
        <a data-testid="issue-body-header-author" href="/alice">Alice Example (alice)</a>
        <a data-testid="issue-body-header-link" href="#issue-1"><relative-time>on Dec 25, 2026</relative-time></a>
        <div data-testid="issue-body-viewer"><div data-testid="markdown-body" class="markdown-body"><p>Opening text.</p></div></div>
      </div>
      <div class="react-issue-comment">
        <div data-testid="comment-viewer-outer-box-IC_abc">
          <div id="issuecomment-42" data-testid="comment-header">
            <div data-testid="comment-header-left-side-items">
              <a href="/bob" data-testid="avatar-link">Bob (bob)</a>
              <a href="#issuecomment-42"><relative-time>on Dec 26, 2026</relative-time></a>
            </div>
            <span data-testid="comment-subject-author">Member</span>
          </div>
          <div data-testid="markdown-body" class="markdown-body"><p>Confirmed locally.</p></div>
        </div>
      </div>
      <div data-testid="comment-viewer-outer-box-IC_hidden">
        <div id="issuecomment-43" data-testid="comment-header">
          <div data-testid="comment-header-left-side-items"><a href="/carol">carol</a><span>Hidden as off-topic</span></div>
        </div>
      </div>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/issues/7");
    expect(thread).not.toBeNull();
    expect(thread!.kind).toBe("issue");
    expect(thread!.title).toBe("Pool exhausted");
    expect(thread!.author).toBe("alice");
    expect(thread!.createdAt).toBe("Dec 25, 2026");
    expect(thread!.labels).toEqual(["bug"]);
    expect(thread!.body).toContain("Opening text.");
    expect(thread!.comments).toHaveLength(1);
    expect(thread!.comments[0]).toMatchObject({
      id: "issuecomment-42",
      author: "bob",
      authorRole: "Member",
      createdAt: "Dec 26, 2026",
    });
    expect(thread!.comments[0]!.body).toContain("Confirmed locally.");
  });

  it("reads the current pull request header without branch names, and review timestamps", () => {
    document.body.innerHTML = `
      <h1 data-component="Heading"><span class="markdownTitle__x">Handle BOM</span><span class="sr-only"> - #19000</span></h1>
      <h2 data-component="PH_Title"><a href="#top"><span>Handle BOM</span></a><span>#19000</span> merged 3 commits into main from fork</h2>
      <span data-component="StateLabel" data-status="pullMerged">Merged</span>
      <div class="timeline-comment" id="issue-9">
        <a class="author" href="/erin">Erin Example (erin)</a>
        <relative-time datetime="2026-05-01T00:00:00Z"></relative-time>
        <div class="comment-body">Please review.</div>
      </div>
      <div class="js-comment" id="pullrequestreview-5">
        <a class="js-timestamp"><relative-time datetime="2026-05-02T00:00:00Z"></relative-time></a>
        <div class="timeline-comment-group timeline-comment" id="pullrequestreview-5">
          <a class="author" href="/frank">frank</a>
          <div class="comment-body">Add a test.</div>
        </div>
      </div>
      <div class="review-thread-component js-comment-container"><span>Resolved thread</span></div>
    `;
    const thread = extractGitHubThread(document, "https://github.com/acme/demo/pull/19000");
    expect(thread!.kind).toBe("pr");
    expect(thread!.title).toBe("Handle BOM");
    expect(thread!.state).toBe("Merged");
    expect(thread!.author).toBe("erin");
    expect(thread!.comments).toHaveLength(1);
    expect(thread!.comments[0]!.createdAt).toBe("2026-05-02T00:00:00Z");
  });

  it("returns null on GitHub pages that are not an issue or pull request", () => {
    document.body.innerHTML = "<h1>Repositories</h1><div class=\"markdown-body\">readme</div>";
    expect(extractGitHubThread(document, "https://github.com/acme/demo")).toBeNull();
    expect(extractGitHubThread(document, "https://github.com/acme/demo/issues")).toBeNull();
  });
});
