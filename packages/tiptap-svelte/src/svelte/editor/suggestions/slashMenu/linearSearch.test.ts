// @vitest-environment jsdom

import type {
  ExternalReferenceDetails,
  LinearIssueSearchResults,
} from "@reintersect/effect/schema";
import type { FrecencyData } from "@reintersect/frecency";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { ExternalReferenceRateLimited } from "@reintersect/effect/schema";
import { ExternalReference } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Harness from "./LinearSearchHarness.test.svelte";
import { linearReferenceId } from "./referenceFrecency";
import SlashSuggestionHarness from "./SlashSuggestionHarness.test.svelte";
import { linearSearchQuery } from "./searchQueries";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    COMPACT_MENU_CONTENT_CLASS: "compact-menu",
    buttonVariants: () => "button",
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
  });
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

const issue: ExternalReferenceDetails = {
  provider: "linear",
  identifier: "REI-123",
  url: "https://linear.app/example/issue/REI-123",
  title: "Find the right issue",
  description: null,
  status: "In Progress",
  assignee: "Demo Person",
  priority: null,
  project: null,
  statusType: "started",
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
};

const issueOf = (identifier: string, title: string) => ({
  ...issue,
  identifier,
  url: `https://linear.app/example/issue/${identifier}`,
  title,
});

const FOUND = [
  issueOf("REI-201", "Find the login form"),
  issueOf("REI-202", "Find the password manager"),
  issueOf("REI-203", "Find the session"),
];

const found = async () => ({ issues: FOUND, nextCursor: null });

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Editor[] = [];

const workspaces = { count: 0 };

const nextScope = () => {
  workspaces.count += 1;

  return `workspace-${workspaces.count}`;
};

const WITHIN_THREE_HOURS = 60_000;
const WITHIN_SEVEN_DAYS = 4 * 24 * 60 * 60 * 1000;

const frecencyKey = (scope: string) => `frecency_external-reference:linear:${scope}`;

const pickedAt = (identifier: string, agos: readonly number[]) => ({
  id: linearReferenceId({ identifier }),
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

const issueIds = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button[role="menuitem"][id*="-issue-"]')].map(
    (button) => button.id.slice(button.id.indexOf("-issue-") + "-issue-".length),
  );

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
  localStorage.clear();
  vi.unstubAllGlobals();
});

const setup = (
  initialQuery = "REI-123",
  fetchResult: () => Promise<typeof LinearIssueSearchResults.Type> = async () => ({
    issues: [issue],
    nextCursor: null,
  }),
  scopeKey = nextScope(),
) => {
  const scope = { current: scopeKey };
  const fetchIssues = vi.fn((_query: string, _filter?: string, _cursor?: string | null) =>
    fetchResult(),
  );
  const hrefs: { account: string | undefined; workspace: string | undefined } = {
    account: "/settings/agents/connectors",
    workspace: undefined,
  };
  const adapter: ExternalReferenceAdapter = {
    accountSettingsHref: () => hrefs.account,
    settingsHref: () => hrefs.workspace,
    resolve: async () => issue,
    scopeKey: () => scope.current,
    searchQueryOptions: (query, filter) => ({
      queryKey: [scope.current, query, filter],
      queryFn: () => fetchIssues(query, filter, null),
    }),
  };
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ExternalReference().baseNodeCreate()],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: `/linear ${initialQuery}` }] },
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

  return { editor, component, fetchIssues, dismiss, scope, adapter, hrefs };
};

const setupSlashSuggestion = (
  initialQuery = "",
  fetchResult: (
    scope: string,
    filter: string,
  ) => Promise<typeof LinearIssueSearchResults.Type> = () =>
    Promise.resolve({ issues: [issue], nextCursor: null }),
) => {
  const scope = { current: "workspace-1" };
  const fetchIssues = vi.fn((_query: string, filter = "all", _cursor: string | null = null) =>
    fetchResult(scope.current, filter),
  );
  const hrefs: { account: string | undefined; workspace: string | undefined } = {
    account: "/settings/agents/connectors",
    workspace: undefined,
  };
  const adapter: ExternalReferenceAdapter = {
    accountSettingsHref: () => hrefs.account,
    settingsHref: () => hrefs.workspace,
    resolve: async () => issue,
    scopeKey: () => scope.current,
    searchQueryOptions: (query, filter) => ({
      queryKey: [scope.current, query, filter],
      queryFn: () => fetchIssues(query, filter, null),
    }),
  };
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ExternalReference().baseNodeCreate()],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: `/linear ${initialQuery}` }] },
      ],
    },
  });
  editors.push(editor);
  const dismiss = vi.fn();
  const component = mount(SlashSuggestionHarness, {
    target: document.body,
    props: { editor, adapter, initialQuery, dismiss },
  });
  mounted.push(component);
  flushSync();

  return { editor, component, fetchIssues, dismiss, scope, adapter, hrefs };
};

it("recognizes only the Linear command and preserves multiword queries", () => {
  expect(linearSearchQuery("linear")).toBe("");
  expect(linearSearchQuery("LINEAR  find this issue")).toBe("find this issue");
  expect(linearSearchQuery("linearity")).toBeUndefined();
  expect(linearSearchQuery("heading title")).toBeUndefined();
});

it("retains Assigned through a keyed scope change without showing the old scope's results", async () => {
  const nextIssue = {
    ...issue,
    identifier: "REI-124",
    url: "https://linear.app/example/issue/REI-124",
    title: "New scope issue",
  };
  const { component, fetchIssues, scope } = setupSlashSuggestion("", (currentScope) =>
    Promise.resolve({
      issues: [currentScope === "workspace-1" ? issue : nextIssue],
      nextCursor: null,
    }),
  );

  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  component.key("Home");
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenLastCalledWith("", "assigned", null));
  expect(document.querySelector('button[aria-checked="true"]')?.textContent).toContain(
    "Assigned to me",
  );

  scope.current = "workspace-2";
  component.syncScope();
  flushSync();
  expect(document.body.textContent).not.toContain(issue.title);
  await vi.waitFor(() => expect(document.body.textContent).toContain(nextIssue.title));
  expect(fetchIssues).toHaveBeenLastCalledWith("", "assigned", null);
  expect(document.body.textContent).not.toContain(issue.title);
  expect(document.querySelector('button[aria-checked="true"]')?.textContent).toContain(
    "Assigned to me",
  );
});

it("keeps Assigned selected while a personal connection reconnects after a scope remount", async () => {
  const recoveredIssue = {
    ...issue,
    identifier: "REI-125",
    url: "https://linear.app/example/issue/REI-125",
    title: "Recovered assigned issue",
  };
  const accountRequired = Object.assign(new Error("Account required"), {
    _tag: "LinearAccountRequired",
  });
  const fetchResult = vi
    .fn<(scope: string, filter: string) => Promise<typeof LinearIssueSearchResults.Type>>()
    .mockResolvedValueOnce({ issues: [issue], nextCursor: null })
    .mockResolvedValueOnce({ issues: [issue], nextCursor: null })
    .mockRejectedValueOnce(accountRequired)
    .mockResolvedValue({ issues: [recoveredIssue], nextCursor: null });
  const { component, fetchIssues, scope } = setupSlashSuggestion("", fetchResult);

  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  component.key("Home");
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenLastCalledWith("", "assigned", null));

  scope.current = "workspace-2";
  component.syncScope();
  flushSync();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Connect your Linear account"),
  );
  expect(document.querySelector('button[aria-checked="true"]')?.textContent).toContain(
    "Assigned to me",
  );
  expect(fetchIssues).toHaveBeenLastCalledWith("", "assigned", null);

  document.querySelector<HTMLButtonElement>('button[id$="-retry"]')?.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain(recoveredIssue.title));
  expect(fetchIssues).toHaveBeenLastCalledWith("", "assigned", null);
  expect(document.querySelector('button[aria-checked="true"]')?.textContent).toContain(
    "Assigned to me",
  );
});

it("does not fetch a one-character query and consumes Enter", () => {
  const { fetchIssues, component, editor } = setup("r");
  expect(fetchIssues).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Keep typing");
  expect(component.key("Enter")).toBe(true);
  expect(editor.getText()).toBe("/linear r");
});

it("inserts the shared enriched reference from a keyboard selection", async () => {
  const { editor, component, dismiss, adapter } = setup();
  adapter.onReferenceInserted = vi.fn();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(document.body.textContent).toContain("In Progress · REI-123 · Demo Person");
  expect(component.key("Enter")).toBe(true);
  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: issue.identifier, title: issue.title, url: issue.url },
  });
  expect(dismiss).toHaveBeenCalledOnce();
  expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
    provider: "linear",
    source: "search",
    display: "chip",
    url: issue.url,
  });
});

it("replaces stale assigned results with personal-account recovery for a different Linear workspace", async () => {
  const { component, fetchIssues, editor } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  fetchIssues.mockRejectedValue(
    Object.assign(new Error("private account details"), {
      _tag: "LinearAccountWorkspaceMismatch",
    }),
  );
  await component.refresh();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Connect the matching Linear account"),
  );
  expect(document.body.textContent).not.toContain(issue.title);
  expect(document.body.textContent).not.toContain("private account details");
  expect(document.body.textContent).toContain("doesn’t match this workspace");
  const link = document.querySelector<HTMLAnchorElement>('a[role="menuitem"]');
  expect(link?.getAttribute("href")).toBe("/settings/agents/connectors");
  expect(link?.target).toBe("_blank");
  expect(editor.getText()).toBe("/linear REI-123");
});

it("does not report an insertion or dismiss when the editor declines the insertion", async () => {
  const { editor, component, dismiss, adapter } = setup();
  adapter.onReferenceInserted = vi.fn();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  const chain = editor.chain();
  vi.spyOn(chain, "run").mockReturnValue(false);
  vi.spyOn(editor, "chain").mockReturnValue(chain);
  component.key("Enter");
  expect(editor.getText()).toBe("/linear REI-123");
  expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  expect(dismiss).not.toHaveBeenCalled();
});

it("disables rate-limited search retries until the deadline without auto-fetching", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  const failure = new ExternalReferenceRateLimited({
    message: "private provider message",
    retryAt: Date.now() + 3000,
  });
  const { component, fetchIssues, editor } = setup("", () => Promise.reject(failure));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Linear request limit reached"),
  );
  const retry = document.querySelector<HTMLButtonElement>('button[id$="-retry"]');
  expect(retry?.disabled).toBe(true);
  component.key("End");
  flushSync();
  expect(editor.view.dom.getAttribute("aria-activedescendant")).toMatch(/-filter-active$/);
  retry?.click();
  expect(fetchIssues).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).not.toContain("private provider message");
  await vi.advanceTimersByTimeAsync(3000);
  flushSync();
  expect(retry?.disabled).toBe(false);
  expect(document.body.textContent).toContain("You can try again now");
  expect(fetchIssues).toHaveBeenCalledTimes(1);
  fetchIssues.mockResolvedValue({ issues: [issue], nextCursor: null });
  component.key("End");
  component.key("Enter");
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(fetchIssues).toHaveBeenCalledTimes(2);
});

it("keeps cached rows but disables refresh during a cooldown", async () => {
  const { component, fetchIssues, editor } = setup("", async () => ({
    issues: [issue],
    nextCursor: "next-1",
  }));
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  fetchIssues.mockRejectedValue(
    new ExternalReferenceRateLimited({
      message: "Rate limited",
      retryAt: Date.now() + 3000,
    }),
  );

  await component.refresh();

  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("temporarily limited requests"),
  );
  expect(document.body.textContent).toContain(issue.title);
  const retry = document.querySelector<HTMLButtonElement>('button[id$="-retry"]');
  expect(retry?.disabled).toBe(true);
  component.key("End");
  flushSync();
  expect(editor.view.dom.getAttribute("aria-activedescendant")).toMatch(/-issue-REI-123$/);
  retry?.click();
  const reads = fetchIssues.mock.calls.length;
  await vi.advanceTimersByTimeAsync(3000);
  flushSync();
  expect(retry?.disabled).toBe(false);
  expect(fetchIssues).toHaveBeenCalledTimes(reads);
});

it("hides old results immediately while the next query is debouncing", async () => {
  const { editor, component, fetchIssues } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  component.updateQuery("new search");
  flushSync();
  expect(document.body.textContent).toContain("Searching Linear");
  expect(document.body.textContent).not.toContain(issue.title);
  expect(component.key("Enter")).toBe(true);
  expect(editor.getText()).toBe("/linear new search");
  expect(fetchIssues).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenCalledTimes(2));
});

it("does not insert a result after the editor content was cleared", async () => {
  const { editor, component, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  editor.commands.clearContent();
  expect(() => component.key("Enter")).not.toThrow();
  expect(editor.getText()).toBe("");
  expect(dismiss).not.toHaveBeenCalled();
});

it("does not insert results from a previous workspace", async () => {
  const { editor, component, scope, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  scope.current = "workspace-2";
  component.key("Enter");
  expect(editor.getText()).toBe("/linear REI-123");
  expect(dismiss).not.toHaveBeenCalled();
});

it("dismisses with Escape without modifying text", () => {
  const { editor, component, dismiss } = setup("");
  expect(component.key("Escape")).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
  expect(editor.getText()).toBe("/linear ");
});

it("shows an actionable disconnected state and retries with Enter", async () => {
  const error = Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" });
  const { component, fetchIssues } = setup("REI-123", () => Promise.reject(error));
  await vi.waitFor(() => expect(document.body.textContent).toContain("Ask a workspace admin"));
  fetchIssues.mockResolvedValue({ issues: [issue], nextCursor: null });
  expect(component.key("Enter")).toBe(true);
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(fetchIssues).toHaveBeenCalledTimes(2);
});

it("shows empty results without inserting or submitting", async () => {
  const { component, editor, dismiss } = setup("missing", async () => ({
    issues: [],
    nextCursor: null,
  }));
  await vi.waitFor(() => expect(document.body.textContent).toContain("No matches for “missing”"));
  expect(component.key("Enter")).toBe(true);
  expect(editor.getText()).toBe("/linear missing");
  expect(dismiss).not.toHaveBeenCalled();
});

it.each([
  ["ExternalReferenceNotFound", "couldn’t find or access that issue"],
  ["ExternalReferenceWorkspaceMismatch", "This link belongs to a different Linear workspace"],
  ["ExternalReferenceInvalidTarget", "Enter a valid Linear issue URL or issue ID"],
])("explains %s without retaining inaccessible rows", async (tag, explanation) => {
  const { component, fetchIssues, editor, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  fetchIssues.mockRejectedValue(Object.assign(new Error("Issue unavailable"), { _tag: tag }));
  await component.refresh();
  await vi.waitFor(() => {
    const statuses = [...document.querySelectorAll('[role="status"]')];
    expect(statuses.some((status) => status.textContent?.includes(explanation))).toBe(true);
  });
  expect(document.body.textContent).not.toContain(issue.title);
  expect(document.body.textContent).not.toContain("try again in a moment");
  expect(document.body.textContent).toContain("Check again");
  component.key("Enter");
  expect(editor.getText()).toBe("/linear REI-123");
  expect(dismiss).not.toHaveBeenCalled();
});

it("selects on click, not the beginning of a touch scroll", async () => {
  const { editor, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  const button = document.querySelector<HTMLButtonElement>('button[role="menuitem"]');
  const touch = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  Object.defineProperty(touch, "pointerType", { value: "touch" });
  expect(button?.dispatchEvent(touch)).toBe(true);
  expect(
    button?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })),
  ).toBe(false);
  expect(editor.getText()).toBe("/linear REI-123");
  expect(dismiss).not.toHaveBeenCalled();
  button?.click();
  expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("externalReference");
  expect(dismiss).toHaveBeenCalledOnce();
});

it("cycles filters forward and backward with Tab without leaving the composer", async () => {
  const { component, fetchIssues, editor, dismiss } = setup("");
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenCalledWith("", "all", null));
  expect(component.key("Tab")).toBe(true);
  flushSync();
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenCalledWith("", "assigned", null));
  expect(editor.getText()).toBe("/linear ");
  expect(component.key("Tab")).toBe(true);
  flushSync();
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenCalledWith("", "active", null));
  expect(component.key("Tab")).toBe(true);
  flushSync();
  expect(document.querySelector('[aria-checked="true"]')?.textContent).toContain("All issues");
  expect(component.key("Tab", true)).toBe(true);
  flushSync();
  expect(document.querySelector('[aria-checked="true"]')?.textContent).toContain("Recently active");
  expect(dismiss).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain("↑↓");
});

it("highlights matching title characters and keeps status and identifier in the subtitle", async () => {
  setup("right");
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  const row = document.querySelector('button[role="menuitem"]');
  expect(
    [...(row?.querySelectorAll(".font-bold") ?? [])].map((part) => part.textContent).join(""),
  ).toBe("right");
  expect(row?.textContent).toContain("In Progress · REI-123 · Demo Person");
});

it("opens personal connectors with Enter without replacing the draft or trapping filter navigation", async () => {
  const { component, editor, fetchIssues, dismiss } = setup("");
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  fetchIssues.mockRejectedValue(
    Object.assign(new Error("Account required"), { _tag: "LinearAccountRequired" }),
  );
  component.key("Home");
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Connect your Linear account"),
  );
  expect(document.body.textContent).not.toContain(
    "Connect or reconnect Linear in workspace settings",
  );
  const link = document.querySelector<HTMLAnchorElement>('a[role="menuitem"]');
  expect(link?.getAttribute("href")).toBe("/settings/agents/connectors");
  expect(link?.target).toBe("_blank");
  const activate = vi.fn((event: Event) => event.preventDefault());
  link?.addEventListener("click", activate);
  const reads = fetchIssues.mock.calls.length;
  expect(component.key("Enter")).toBe(true);
  expect(activate).toHaveBeenCalledOnce();
  expect(fetchIssues).toHaveBeenCalledTimes(reads);
  expect(editor.getText()).toBe("/linear ");
  expect(dismiss).not.toHaveBeenCalled();
  fetchIssues.mockResolvedValue({ issues: [issue], nextCursor: null });
  const checkConnection = document.querySelector<HTMLButtonElement>('button[role="menuitem"]');
  expect(checkConnection?.textContent).toContain("Refresh");
  checkConnection?.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(editor.getText()).toBe("/linear ");
  component.key("Home");
  component.key("ArrowDown");
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();
  expect(document.querySelector('button[aria-checked="true"]')?.textContent).toContain(
    "Recently active",
  );
  expect(component.key("Escape")).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
});

it("describes assigned empty results within the workspace connection without implying there are no issues", async () => {
  const { component, editor } = setup("", async () => ({ issues: [], nextCursor: null }));
  await vi.waitFor(() => expect(document.body.textContent).toContain("No issues yet"));
  component.key("Home");
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();
  await vi.waitFor(() => expect(document.body.textContent).toContain("No assigned issues found"));
  expect(document.body.textContent?.replace(/\s+/gu, " ")).toContain(
    "through this workspace’s connection",
  );
  expect(document.body.textContent).not.toContain("No issues yet");
  expect(editor.getText()).toBe("/linear ");
  component.updateQuery("missing");
  flushSync();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("No assigned issues match “missing”"),
  );
});

it("retries a missing-account error with Enter when no settings destination is provided", async () => {
  const error = Object.assign(new Error("Account required"), { _tag: "LinearAccountRequired" });
  const { component, fetchIssues, hrefs } = setup("", () => Promise.reject(error));
  hrefs.account = undefined;
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Connect your Linear account"),
  );
  expect(document.querySelector('a[role="menuitem"]')).toBeNull();
  fetchIssues.mockResolvedValue({ issues: [issue], nextCursor: null });
  expect(component.key("Enter")).toBe(true);
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(fetchIssues).toHaveBeenCalledTimes(2);
});

it("keeps search to the first page without paging controls", async () => {
  const { component, fetchIssues, editor } = setup("", async () => ({
    issues: [issue],
    nextCursor: "next-1",
  }));
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  expect(document.body.textContent).not.toContain("Load more");
  component.key("End");
  component.key("Enter");
  expect(fetchIssues).toHaveBeenCalledTimes(1);
  expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("externalReference");
});

it("preserves current-query rows during background refresh and hides them after an access failure", async () => {
  const { component, fetchIssues } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  const rejectPending = vi.fn<(error: Error) => void>();
  const pending = new Promise<typeof LinearIssueSearchResults.Type>((_resolve, reject) => {
    rejectPending.mockImplementation(reject);
  });
  fetchIssues.mockReturnValueOnce(pending);
  const refreshed = component.refresh();
  await vi.waitFor(() => expect(document.body.textContent).toContain("Refreshing results"));
  expect(document.body.textContent).toContain(issue.title);
  rejectPending(new Error("Temporary failure"));
  await refreshed;
  await vi.waitFor(() => expect(document.body.textContent).toContain("Couldn’t refresh"));
  expect(document.body.textContent).toContain(issue.title);
  fetchIssues.mockRejectedValue(
    Object.assign(new Error("Revoked"), { _tag: "ExternalReferenceDisconnected" }),
  );
  await component.refresh();
  await vi.waitFor(() => expect(document.body.textContent).toContain("Ask a workspace admin"));
  expect(document.body.textContent).not.toContain(issue.title);
});

it("resets selected rows when the query changes and accepts a recognized long issue URL", async () => {
  const second = {
    ...issue,
    identifier: "REI-124",
    url: "https://linear.app/example/issue/REI-124",
    title: "Second issue",
  };
  const { component, editor, fetchIssues } = setup("", async () => ({
    issues: [issue, second],
    nextCursor: null,
  }));
  await vi.waitFor(() => expect(document.body.textContent).toContain(second.title));
  component.key("ArrowDown");
  const url = `https://linear.app/example/issue/REI-123/${"long-title-".repeat(25)}`;
  component.updateQuery(url);
  flushSync();
  expect(document.body.textContent).not.toContain(second.title);
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenLastCalledWith(url, "all", null));
  await vi.waitFor(() => expect(document.body.textContent).toContain(second.title));
  component.key("Enter");
  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: "REI-123" },
  });
});

it("offers workspace recovery only when the application provides an authorized destination", async () => {
  const error = Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" });
  const { component, editor, hrefs } = setup("", () => Promise.reject(error));
  hrefs.workspace = "/settings/workspace/agents/connectors";
  await vi.waitFor(() => expect(document.body.textContent).toContain("Connect Linear"));
  const link = document.querySelector<HTMLAnchorElement>('a[role="menuitem"]');
  const activate = vi.fn((event: Event) => event.preventDefault());
  link?.addEventListener("click", activate);
  component.key("Enter");
  expect(activate).toHaveBeenCalledOnce();
  expect(link?.target).toBe("_blank");
  expect(editor.getText()).toBe("/linear ");
});

it("shows the empty state without requesting further pages", async () => {
  const { fetchIssues } = setup("", async () => ({ issues: [], nextCursor: "next-1" }));
  await vi.waitFor(() => expect(document.body.textContent).toContain("No issues yet"));
  expect(document.body.textContent).not.toContain("Load more");
  expect(fetchIssues).toHaveBeenCalledTimes(1);
});

it("lifts a picked issue above the API order on the next search of the same term", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { find: [pickedAt("REI-202", [WITHIN_THREE_HOURS])] });
  setup("find", found, workspace);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-202", "REI-201", "REI-203"]));
});

it("lifts a picked issue when the typed term is a shorter form of the picked term", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { find: [pickedAt("REI-202", [WITHIN_THREE_HOURS])] });
  setup("fin", found, workspace);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-202", "REI-201", "REI-203"]));
});

it("keeps the picked issue first on Assigned to me and on Recently active", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { find: [pickedAt("REI-203", [WITHIN_THREE_HOURS])] });
  const { component, fetchIssues } = setup("find", found, workspace);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-203", "REI-201", "REI-202"]));

  component.key("Tab");
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenLastCalledWith("find", "assigned", null));
  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-203", "REI-201", "REI-202"]));

  component.key("Tab");
  await vi.waitFor(() => expect(fetchIssues).toHaveBeenLastCalledWith("find", "active", null));
  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-203", "REI-201", "REI-202"]));
});

it("orders two picked issues by their frecency score and keeps the rest in API order", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, {
    find: [
      pickedAt("REI-201", [WITHIN_SEVEN_DAYS]),
      pickedAt("REI-203", [WITHIN_THREE_HOURS, WITHIN_THREE_HOURS]),
    ],
  });
  setup("find", found, workspace);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-203", "REI-201", "REI-202"]));
});

it("ignores picks recorded under another workspace", async () => {
  seedFrecency(nextScope(), { find: [pickedAt("REI-203", [WITHIN_THREE_HOURS])] });
  setup("find", found);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-201", "REI-202", "REI-203"]));
});

it("records the inserted issue under the term that was on screen", async () => {
  const workspace = nextScope();
  const { component } = setup("find", found, workspace);
  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-201", "REI-202", "REI-203"]));

  component.key("Enter");

  const stored = storedFrecency(workspace);
  expect(stored?.queries.find?.map((selection) => selection.id)).toEqual([
    linearReferenceId({ identifier: "REI-201" }),
  ]);
  expect(Object.keys(stored?.selections ?? {})).toEqual([
    linearReferenceId({ identifier: "REI-201" }),
  ]);
});

it("keeps the API order when localStorage refuses to read", async () => {
  const workspace = nextScope();
  seedFrecency(workspace, { find: [pickedAt("REI-203", [WITHIN_THREE_HOURS])] });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => {
    if (key.startsWith("frecency_")) throw new Error("storage is unavailable");

    return null;
  });
  setup("find", found, workspace);

  await vi.waitFor(() => expect(issueIds()).toEqual(["REI-201", "REI-202", "REI-203"]));
});

it("keeps touch scrolling from moving the active Linear result or dragging the composer", async () => {
  const secondIssue = {
    ...issue,
    identifier: "REI-456",
    url: "https://linear.app/example/issue/REI-456",
    title: "Another issue",
  };
  const { editor, dismiss } = setup("REI", async () => ({
    issues: [issue, secondIssue],
    nextCursor: null,
  }));
  await vi.waitFor(() => expect(document.body.textContent).toContain(secondIssue.title));
  const button = document.querySelector<HTMLButtonElement>('button[id$="-issue-REI-456"]');
  expect(button).not.toBeNull();
  expect(button?.closest("[data-vaul-no-drag]")).not.toBeNull();
  const selected = editor.view.dom.getAttribute("aria-activedescendant");
  const touch = new MouseEvent("pointermove", { bubbles: true, cancelable: true });
  Object.defineProperty(touch, "pointerType", { value: "touch" });
  expect(button?.dispatchEvent(touch)).toBe(true);
  flushSync();
  expect(editor.view.dom.getAttribute("aria-activedescendant")).toBe(selected);
  expect(editor.getText()).toBe("/linear REI");
  expect(dismiss).not.toHaveBeenCalled();
  button?.click();
  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: "REI-456" },
  });
});

it("scrolls keyboard-selected Linear actions into view", async () => {
  const { component, editor } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
  const filter = document.querySelector<HTMLButtonElement>('button[id$="-filter-all"]');
  expect(filter).not.toBeNull();
  const scrollIntoView = vi.fn();
  Object.defineProperty(filter, "scrollIntoView", { value: scrollIntoView, configurable: true });
  expect(component.key("Home")).toBe(true);
  await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" }));
  expect(editor.view.dom.getAttribute("aria-activedescendant")).toBe(filter?.id);
});
