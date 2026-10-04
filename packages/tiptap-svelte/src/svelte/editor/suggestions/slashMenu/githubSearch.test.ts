// @vitest-environment jsdom

import type { GithubSearchResults } from "@reintersect/effect/schema";
import type { FrecencyData } from "@reintersect/frecency";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { ExternalReferenceRateLimited, externalRefOfTarget } from "@reintersect/effect/schema";
import { ExternalReference } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Harness from "./GithubSearchHarness.test.svelte";
import { githubSearchRows, rankGithubSearchResults } from "./githubSearchRows";
import { githubSearchQuery, githubSearchRequest } from "./searchQueries";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: FacehashAvatar } = await import(
      "#svelte/nodes/externalReference/FacehashAvatarStub.test.svelte"
    );

    return {
      COMPACT_MENU_CONTENT_CLASS: "compact-menu",
      buttonVariants: () => "button",
      cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
      syncShimmerPhase: () => undefined,
      useTimestamp: () => ({ time: "2h ago" }),
      useIsPhone: () => ({ current: false }),
      FacehashAvatar,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));

const REPOSITORY = {
  target: {
    provider: "github",
    kind: "repository",
    owner: "acme",
    repo: "app",
    identifier: "acme/app",
    url: "https://github.com/acme/app",
  },
  repository: "acme/app",
  title: "app",
  description: null,
  private: false,
  defaultBranch: "dev",
} as const;

const ISSUE = {
  target: {
    provider: "github",
    kind: "issue",
    owner: "acme",
    repo: "app",
    number: 12,
    identifier: "acme/app#12",
    url: "https://github.com/acme/app/issues/12",
  },
  repository: "acme/app",
  title: "Login form drops the password manager",
  state: "closed",
  stateReason: "not_planned",
  author: "octocat",
  updatedAt: null,
  commentCount: 3,
} as const;

const PULL_REQUEST = {
  target: {
    provider: "github",
    kind: "pull_request",
    owner: "acme",
    repo: "app",
    number: 12,
    identifier: "acme/app#12",
    url: "https://github.com/acme/app/pull/12",
  },
  repository: "acme/app",
  title: "Rework the login form",
  state: "open",
  draft: false,
  author: "hubot",
  updatedAt: null,
} as const;

const CODE = {
  target: {
    provider: "github",
    kind: "file",
    owner: "acme",
    repo: "app",
    ref: "dev",
    path: "src/lib/login.ts",
    identifier: "acme/app:src/lib/login.ts",
    url: "https://github.com/acme/app/blob/dev/src/lib/login.ts",
  },
  repository: "acme/app",
  title: "login.ts",
  path: "src/lib/login.ts",
  ref: "dev",
  language: "TypeScript",
} as const;

const results = (overrides: Partial<GithubSearchResults> = {}): GithubSearchResults => ({
  repositories: [REPOSITORY],
  issues: [ISSUE],
  pullRequests: [PULL_REQUEST],
  code: { items: [CODE], unavailable: null },
  truncated: false,
  ...overrides,
});

const empty = (overrides: Partial<GithubSearchResults> = {}): GithubSearchResults =>
  results({
    repositories: [],
    issues: [],
    pullRequests: [],
    code: { items: [], unavailable: null },
    ...overrides,
  });

const issueTitled = (number: number, title: string) => ({
  ...ISSUE,
  title,
  target: { ...ISSUE.target, number, identifier: `acme/app#${number}` },
});

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Editor[] = [];

const workspaces = { count: 0 };

const nextScope = () => {
  workspaces.count += 1;

  return `workspace-${workspaces.count}`;
};

const WITHIN_THREE_HOURS = 60_000;
const WITHIN_SEVEN_DAYS = 4 * 24 * 60 * 60 * 1000;

const frecencyKey = (scope: string) => `frecency_external-reference:github:${scope}`;

const pickedAt = (id: string, agos: readonly number[]) => ({
  id,
  timesSelected: agos.length,
  selectedAt: agos.map((ago) => Date.now() - ago),
});

const seedFrecency = (scope: string, queries: FrecencyData["queries"]) =>
  localStorage.setItem(
    frecencyKey(scope),
    JSON.stringify({ queries, selections: {}, recentSelections: [] } satisfies FrecencyData),
  );

const storedFrecency = (scope: string): FrecencyData | null =>
  JSON.parse(localStorage.getItem(frecencyKey(scope)) ?? "null");

const REPOSITORY_REF = externalRefOfTarget(REPOSITORY.target);
const ISSUE_REF = externalRefOfTarget(ISSUE.target);
const PULL_REQUEST_REF = externalRefOfTarget(PULL_REQUEST.target);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const setup = (
  initialQuery = "login",
  fetchResult: () => Promise<GithubSearchResults> = async () => results(),
  scopeKey = nextScope(),
) => {
  const scope = { current: scopeKey };
  const hrefs: { account: string | undefined; workspace: string | undefined } = {
    account: "/settings/agents/connectors",
    workspace: "/settings/workspace/integrations",
  };
  const fetchSearch = vi.fn((_query: string, _filter?: string) => fetchResult());
  const adapter: ExternalReferenceAdapter = {
    accountSettingsHref: () => hrefs.account,
    settingsHref: () => hrefs.workspace,
    resolve: () => Promise.reject(new Error("Unexpected resolve")),
    scopeKey: () => scope.current,
    searchGithubQueryOptions: (query, filter) => ({
      queryKey: [scope.current, query, filter],
      queryFn: () => fetchSearch(query, filter),
    }),
  };
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ExternalReference().baseNodeCreate()],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: `/github ${initialQuery}` }] },
      ],
    },
  });
  editors.push(editor);
  const dismiss = vi.fn();
  const component = mount(Harness, {
    target: document.body,
    props: { editor, adapter, initialQuery, dismiss },
  });
  mounted.push(component);
  flushSync();

  return { editor, component, fetchSearch, dismiss, scope, adapter, hrefs };
};

const checkedFilter = () =>
  document.querySelector('[role="menuitemradio"][aria-checked="true"]')?.textContent?.trim();

const rowButtons = () => [
  ...document.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'),
];

const rowIds = () => {
  const prefix = `${document.querySelector('[role="menu"]')?.id ?? ""}-`;

  return rowButtons().map((button) => button.id.slice(prefix.length));
};

const activeDescendant = (editor: Editor) => editor.view.dom.getAttribute("aria-activedescendant");

it("recognizes only the GitHub command and reads every filter word alias", () => {
  expect(githubSearchQuery("github")).toBe("");
  expect(githubSearchQuery("GITHUB  login form")).toBe("login form");
  expect(githubSearchQuery("githubbery")).toBeUndefined();
  expect(githubSearchQuery("heading title")).toBeUndefined();
  expect(githubSearchRequest("login")).toEqual({ filter: "all", term: "login" });
  for (const word of ["r", "R", "repo", "repos"]) {
    expect(githubSearchRequest(`${word} app`)).toEqual({ filter: "repositories", term: "app" });
  }
  for (const word of ["i", "I", "issue", "issues"]) {
    expect(githubSearchRequest(`${word} login`)).toEqual({ filter: "issues", term: "login" });
  }
  for (const word of ["p", "P", "pr", "PRS", "mr", "mrs"]) {
    expect(githubSearchRequest(`${word}  login form`)).toEqual({
      filter: "pull_requests",
      term: "login form",
    });
  }
  for (const word of ["c", "C", "code", "files"]) {
    expect(githubSearchRequest(`${word} login`)).toEqual({ filter: "code", term: "login" });
  }
  expect(githubSearchRequest("code")).toEqual({ filter: "code", term: "" });
  expect(githubSearchRequest("codes")).toEqual({ filter: "all", term: "codes" });
  expect(githubSearchRequest("routing")).toEqual({ filter: "all", term: "routing" });
  expect(githubSearchRequest("login r")).toEqual({ filter: "all", term: "login r" });
});

it("flattens every kind into one list and keeps an issue apart from a pull request of one number", () => {
  const rows = githubSearchRows(results());

  expect(rows.map((row) => row.id)).toEqual([
    "repositories-acme/app",
    "issues-acme/app#12",
    "pull-requests-acme/app#12",
    "code-acme/app:src/lib/login.ts",
  ]);
  expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
  expect(rows[1]).toMatchObject({ kind: "issue", state: "Not planned" });
  expect(rows[2]).toMatchObject({ kind: "pull_request", state: "Open" });
  expect(rows[3]).toMatchObject({ kind: "file", title: "login.ts", directory: "src/lib/" });
});

it("keeps only the asked kind in API order on a kind tab", () => {
  expect(githubSearchRows(results(), "issues").map((row) => row.id)).toEqual([
    "issues-acme/app#12",
  ]);
  expect(githubSearchRows(results(), "pull_requests").map((row) => row.id)).toEqual([
    "pull-requests-acme/app#12",
  ]);
  expect(githubSearchRows(results(), "code").map((row) => row.id)).toEqual([
    "code-acme/app:src/lib/login.ts",
  ]);
  expect(githubSearchRows(empty(), "repositories")).toEqual([]);
});

it("ranks a name match over a word match over containment and lists the misses last", () => {
  const ranked = rankGithubSearchResults(
    "login",
    results({
      repositories: [],
      pullRequests: [],
      code: { items: [], unavailable: null },
      issues: [
        issueTitled(1, "Relogin loop drops the session"),
        issueTitled(2, "Login form drops the password manager"),
        issueTitled(3, "Rework the login form"),
        issueTitled(4, "Password manager notes"),
      ],
    }),
  );

  expect(ranked.map((row) => row.title)).toEqual([
    "Login form drops the password manager",
    "Rework the login form",
    "Relogin loop drops the session",
    "Password manager notes",
  ]);
});

it("breaks a tie by kind and keeps the API order inside a kind", () => {
  const ranked = rankGithubSearchResults(
    "login",
    results({
      repositories: [{ ...REPOSITORY, title: "login-service" }],
      issues: [issueTitled(1, "Login one"), issueTitled(2, "Login two")],
      pullRequests: [{ ...PULL_REQUEST, title: "Login three" }],
    }),
  );

  expect(ranked.map((row) => row.kind)).toEqual([
    "repository",
    "issue",
    "issue",
    "pull_request",
    "file",
  ]);
  expect(ranked.map((row) => row.title)).toEqual([
    "login-service",
    "Login one",
    "Login two",
    "Login three",
    "login.ts",
  ]);
});

it("scores a repository on its owner and name and leaves an empty term in kind order", () => {
  expect(rankGithubSearchResults("acme", results()).map((row) => row.id)).toEqual([
    "repositories-acme/app",
    "issues-acme/app#12",
    "pull-requests-acme/app#12",
    "code-acme/app:src/lib/login.ts",
  ]);
  expect(rankGithubSearchResults("", results()).map((row) => row.id)).toEqual([
    "repositories-acme/app",
    "issues-acme/app#12",
    "pull-requests-acme/app#12",
    "code-acme/app:src/lib/login.ts",
  ]);
});

it("does not search a one-character query and names the tabs and the filter words", () => {
  const { fetchSearch, component, editor } = setup("x");

  expect(fetchSearch).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Tab switches the filter, or start with repos,");
  expect(component.key("Enter")).toBe(true);
  expect(editor.getText()).toBe("/github x");
});

it("opens on All with the strongest match first and every kind in one list", async () => {
  const { fetchSearch } = setup();

  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  expect(fetchSearch).toHaveBeenLastCalledWith("login", "all");
  expect(checkedFilter()).toBe("All");
  expect(rowIds()).toEqual([
    "issues-acme/app#12",
    "code-acme/app:src/lib/login.ts",
    "pull-requests-acme/app#12",
    "repositories-acme/app",
  ]);
});

it("renders a row title with plain hyphens in place of typographic dashes", async () => {
  const emDash = String.fromCodePoint(0x20_14);
  const enDash = String.fromCodePoint(0x20_13);
  setup("login", async () =>
    results({
      issues: [issueTitled(9, `Login form ${emDash} the password manager ${enDash} drops it`)],
    }),
  );

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Login form - the password manager - drops it"),
  );
  expect(document.body.textContent).not.toContain(emDash);
  expect(document.body.textContent).not.toContain(enDash);
});

it("cycles the tabs with Tab and Shift+Tab and asks the search again for each one", async () => {
  const { component, fetchSearch } = setup();

  await vi.waitFor(() => expect(fetchSearch).toHaveBeenLastCalledWith("login", "all"));
  expect(component.key("Tab")).toBe(true);
  flushSync();
  expect(checkedFilter()).toBe("Repositories");
  await vi.waitFor(() => expect(fetchSearch).toHaveBeenLastCalledWith("login", "repositories"));
  await vi.waitFor(() => expect(rowIds()).toEqual(["repositories-acme/app"]));

  component.key("Tab");
  flushSync();
  expect(checkedFilter()).toBe("Issues");
  component.key("Tab");
  flushSync();
  expect(checkedFilter()).toBe("Pull requests");
  component.key("Tab");
  flushSync();
  expect(checkedFilter()).toBe("Code");
  await vi.waitFor(() => expect(fetchSearch).toHaveBeenLastCalledWith("login", "code"));
  await vi.waitFor(() => expect(rowIds()).toEqual(["code-acme/app:src/lib/login.ts"]));

  component.key("Tab");
  flushSync();
  expect(checkedFilter()).toBe("All");
  expect(component.key("Tab", true)).toBe(true);
  flushSync();
  expect(checkedFilter()).toBe("Code");
});

it("checks the tab the query's filter word names and follows a later word", async () => {
  const { component, fetchSearch } = setup("issues login");

  await vi.waitFor(() => expect(fetchSearch).toHaveBeenLastCalledWith("login", "issues"));
  await vi.waitFor(() => expect(rowIds()).toEqual(["issues-acme/app#12"]));
  expect(checkedFilter()).toBe("Issues");

  component.updateQuery("prs login");
  await vi.waitFor(() => expect(fetchSearch).toHaveBeenLastCalledWith("login", "pull_requests"));
  await vi.waitFor(() => expect(rowIds()).toEqual(["pull-requests-acme/app#12"]));
  expect(checkedFilter()).toBe("Pull requests");
});

it("inserts the selected result as a reference node and reports the insertion", async () => {
  const { editor, component, dismiss, adapter } = setup();
  adapter.onReferenceInserted = vi.fn();
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  expect(document.body.textContent).toContain("acme/app #12");

  component.key("Home");
  expect(component.key("Enter")).toBe(true);
  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: ISSUE.target.identifier, title: ISSUE.title, url: ISSUE.target.url },
  });
  expect(dismiss).toHaveBeenCalledOnce();
  expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
    provider: "github",
    source: "search",
    display: "chip",
    url: ISSUE.target.url,
  });
});

it("inserts a code result under its file name and full blob url", async () => {
  const { editor, component } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(CODE.path));

  component.key("Home");
  component.key("ArrowDown");
  component.key("Enter");
  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: CODE.target.identifier, title: "login.ts", url: CODE.target.url },
  });
});

it("ignores a hover from a pointer that has not moved since the menu opened", async () => {
  const { editor } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));

  const [first, second] = rowButtons();
  expect(activeDescendant(editor)).toBe(first?.id);
  second?.dispatchEvent(new MouseEvent("mouseenter"));
  flushSync();
  expect(activeDescendant(editor)).toBe(first?.id);

  window.dispatchEvent(new MouseEvent("mousemove"));
  flushSync();
  expect(activeDescendant(editor)).toBe(second?.id);
  first?.dispatchEvent(new MouseEvent("mouseenter"));
  flushSync();
  expect(activeDescendant(editor)).toBe(first?.id);
});

it("offers the personal connector on All and puts it in place of results on Code", async () => {
  const { hrefs, component, editor } = setup("login", async () =>
    results({ code: { items: [], unavailable: "personal_connection_required" } }),
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));

  const connect = document.querySelector<HTMLAnchorElement>(`a[id$="-connect"]`);
  expect(connect?.textContent).toContain("Connect your GitHub account to search code");
  expect(connect?.getAttribute("href")).toBe(hrefs.account);
  expect(connect?.target).toBe("_blank");
  component.key("End");
  flushSync();
  expect(activeDescendant(editor)).toBe(connect?.id);

  component.updateQuery("code login");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Code search needs your GitHub account"),
  );
  expect(checkedFilter()).toBe("Code");
  expect(document.body.textContent).not.toContain(ISSUE.title);
  expect(document.querySelector<HTMLAnchorElement>(`a[id$="-connect"]`)?.getAttribute("href")).toBe(
    hrefs.account,
  );
});

it("says when the linked repositories held nothing and still offers the connector", async () => {
  const { hrefs } = setup("login", async () =>
    empty({ code: { items: [], unavailable: "personal_connection_required" } }),
  );

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Nothing matched in the linked repositories"),
  );
  expect(document.querySelector<HTMLAnchorElement>(`a[id$="-connect"]`)?.getAttribute("href")).toBe(
    hrefs.account,
  );
});

it("warns that a truncated answer is only the first matches", async () => {
  setup("login", async () => results({ truncated: true }));

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Showing the first matches, refine the search"),
  );
});

it("reuses the provider's rate-limit copy and disables retry until the deadline", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  const failure = new ExternalReferenceRateLimited({
    message: "private provider message",
    retryAt: Date.now() + 3000,
  });
  const { component, fetchSearch, editor } = setup("login", () => Promise.reject(failure));

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("GitHub request limit reached"),
  );
  expect(document.body.textContent).not.toContain("private provider message");
  const retry = document.querySelector<HTMLButtonElement>('button[id$="-retry"]');
  expect(retry?.disabled).toBe(true);
  retry?.click();
  expect(fetchSearch).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(3000);
  flushSync();
  expect(retry?.disabled).toBe(false);
  fetchSearch.mockResolvedValue(results());
  component.key("End");
  component.key("Enter");
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  expect(editor.getText()).toBe("/github login");
});

it("offers workspace recovery for a disconnected installation", async () => {
  const error = Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" });
  const { hrefs, fetchSearch } = setup("login", () => Promise.reject(error));

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Connect or reconnect GitHub"),
  );
  const recover = document.querySelector<HTMLAnchorElement>('a[id$="-recover"]');
  expect(recover?.getAttribute("href")).toBe(hrefs.workspace);
  expect(recover?.target).toBe("_blank");
  fetchSearch.mockResolvedValue(results());
  document.querySelector<HTMLButtonElement>('button[id$="-retry"]')?.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
});

it("does not insert results from a previous workspace", async () => {
  const { editor, component, scope, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));

  scope.current = "workspace-2";
  component.key("Enter");
  expect(editor.getText()).toBe("/github login");
  expect(dismiss).not.toHaveBeenCalled();
});

it("dismisses with Escape without modifying the typed command", () => {
  const { editor, component, dismiss } = setup("");

  expect(component.key("Escape")).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
  expect(editor.getText()).toBe("/github ");
});

it("lifts a picked row above the ranked list on the next search of the same term", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { login: [pickedAt(REPOSITORY_REF, [WITHIN_THREE_HOURS])] });
  setup("login", undefined, workspace);

  await vi.waitFor(() =>
    expect(rowIds()).toEqual([
      "repositories-acme/app",
      "issues-acme/app#12",
      "code-acme/app:src/lib/login.ts",
      "pull-requests-acme/app#12",
    ]),
  );
});

it("lifts a picked row when the typed term is a shorter form of the picked term", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { login: [pickedAt(REPOSITORY_REF, [WITHIN_THREE_HOURS])] });
  setup("log", undefined, workspace);

  await vi.waitFor(() =>
    expect(rowIds()).toEqual([
      "repositories-acme/app",
      "issues-acme/app#12",
      "code-acme/app:src/lib/login.ts",
      "pull-requests-acme/app#12",
    ]),
  );
});

it("orders two picked rows by their frecency score and keeps the rest in ranked order", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, {
    login: [
      pickedAt(PULL_REQUEST_REF, [WITHIN_SEVEN_DAYS]),
      pickedAt(REPOSITORY_REF, [WITHIN_THREE_HOURS, WITHIN_THREE_HOURS]),
    ],
  });
  setup("login", undefined, workspace);

  await vi.waitFor(() =>
    expect(rowIds()).toEqual([
      "repositories-acme/app",
      "pull-requests-acme/app#12",
      "issues-acme/app#12",
      "code-acme/app:src/lib/login.ts",
    ]),
  );
});

it("ignores picks recorded under another workspace", async () => {
  seedFrecency(nextScope(), { login: [pickedAt(REPOSITORY_REF, [WITHIN_THREE_HOURS])] });
  setup();

  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  expect(rowIds()).toEqual([
    "issues-acme/app#12",
    "code-acme/app:src/lib/login.ts",
    "pull-requests-acme/app#12",
    "repositories-acme/app",
  ]);
});

it("records the inserted row under the term that was on screen", async () => {
  const workspace = nextScope();
  const { component } = setup("login", undefined, workspace);
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));

  component.key("Home");
  component.key("Enter");

  const stored = storedFrecency(workspace);
  expect(stored?.queries.login?.map((selection) => selection.id)).toEqual([ISSUE_REF]);
  expect(stored?.queries.login?.[0]?.timesSelected).toBe(1);
  expect(Object.keys(stored?.selections ?? {})).toEqual([ISSUE_REF]);
  expect(stored?.recentSelections).toEqual([ISSUE_REF]);
});

it("keeps the ranked order when localStorage refuses to read", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { login: [pickedAt(REPOSITORY_REF, [WITHIN_THREE_HOURS])] });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => {
    if (key.startsWith("frecency_")) throw new Error("storage is unavailable");

    return null;
  });
  setup("login", undefined, workspace);

  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  expect(rowIds()).toEqual([
    "issues-acme/app#12",
    "code-acme/app:src/lib/login.ts",
    "pull-requests-acme/app#12",
    "repositories-acme/app",
  ]);
});

it("keeps result touch gestures native inside the bounded suggestion scroller", async () => {
  const { editor, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(ISSUE.title));
  const row = document.querySelector<HTMLButtonElement>('button[role="menuitem"]');
  expect(row).not.toBeNull();
  expect(row?.closest("[data-vaul-no-drag]")).not.toBeNull();
  expect(row?.closest("[data-scroll-area-viewport]")).not.toBeNull();
  const before = editor.getText();
  const touch = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  Object.defineProperty(touch, "pointerType", { value: "touch" });
  expect(row?.dispatchEvent(touch)).toBe(true);
  expect(editor.getText()).toBe(before);
  expect(dismiss).not.toHaveBeenCalled();
  row?.click();
  expect(dismiss).toHaveBeenCalledOnce();
  expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("externalReference");
});
