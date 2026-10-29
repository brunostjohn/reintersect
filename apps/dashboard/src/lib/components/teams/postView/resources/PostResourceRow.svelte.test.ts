import type { JSONContent } from "@tiptap/core";
import type { ResourceRow } from "./types";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORY_COMPLETE, STORY_ERRORED, STORY_UNKNOWN } from "$lib/components/zero/storyZero";
import PostResourceRowTest from "./PostResourceRow.test.svelte";

const capture = vi.hoisted(() => vi.fn());
const openExternal = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$app/state", () => ({ page: { url: new URL("https://app.reintersect.com/") } }));
vi.mock("$lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/utils")>()),
  openUrlInNewContext: openExternal,
}));

const ISSUE: ResourceRow = {
  provider: "Linear",
  externalRef: "linear:issue:PLT-418",
  url: "https://linear.app/reintersect/issue/PLT-418",
  title: "Write the manual replica reset runbook",
  savedTitle: null,
  state: "In Progress",
  stateType: "started",
  stateColor: "#f2c94c",
  synced: true,
  details: undefined,
  group: "linked",
  chip: "linked",
  reason: null,
};

const UNRESOLVABLE: ResourceRow = {
  ...ISSUE,
  provider: "Github",
  externalRef: "github:pr:reintersect/dashboard#1612",
  url: "https://example.com/reintersect/dashboard/pull/1612",
  title: "Keep the replica lag alarm under two minutes",
};

const FILE: ResourceRow = {
  ...ISSUE,
  provider: "Github",
  externalRef:
    "github:file:reintersect/reintersect:18b4a776e2a51d1cd7368cb73fc3510b4843a994:apps/background-jobs/src/memory/profile.ts",
  url: "https://github.com/reintersect/reintersect/blob/18b4a776e2a51d1cd7368cb73fc3510b4843a994/apps/background-jobs/src/memory/profile.ts",
  title: "profile.ts",
  state: null,
  stateType: null,
  stateColor: null,
};

const WEB_PAGE: ResourceRow = {
  ...ISSUE,
  provider: "Web",
  externalRef: "web:https://vercel.com/blog/ai-sdk-6",
  url: "https://vercel.com/blog/ai-sdk-6",
  title: "AI SDK 6",
  state: null,
  stateType: null,
  stateColor: null,
};

const DECISION: ResourceRow = {
  ...ISSUE,
  provider: "Reintersect",
  externalRef: "reintersect:decision:decision_alarm",
  url: "https://app.reintersect.com/circles/platform/conversation/post_runbook#decision-decision_alarm",
  title: "Hold the replica alarm at ninety seconds",
  state: null,
  stateType: null,
  stateColor: null,
};

const CALL = {
  ...DECISION,
  externalRef: "reintersect:call:call-1",
  url: "https://app.reintersect.com/circles/platform/conversation/post_runbook/call/call-1/summary",
  title: "Calls rollout",
  details: {
    provider: "reintersect",
    kind: "call",
    access: "restricted",
    identifier: "call-1",
    url: "https://app.reintersect.com/circles/platform/conversation/post_runbook/call/call-1/summary",
    title: "Calls rollout",
    description: null,
  },
} satisfies ResourceRow;

const PERSON = {
  ...DECISION,
  externalRef: "reintersect:person:member-grace",
  url: "https://app.reintersect.com/people/member-grace",
  title: "Grace Hopper",
  details: {
    provider: "reintersect",
    kind: "person",
    access: "restricted",
    identifier: "member-grace",
    url: "https://app.reintersect.com/people/member-grace",
    title: "Person",
    description: null,
  },
} satisfies ResourceRow;

const CALL_RECORD = {
  status: "ended",
  title: CALL.title,
  startedAt: new Date(2026, 8, 30, 10).getTime(),
  durationSeconds: 3120,
  summary: { headline: "Connect walkthrough and migration debugging" },
};

type Harness = { replyContent: () => JSONContent };

const renderRow = async (props: { row?: ResourceRow; composer?: boolean } = {}) => {
  const { component } = render(PostResourceRowTest, { row: ISSUE, ...props });
  await tick();

  return component as unknown as Harness;
};

const openMenu = async (row: ResourceRow) => {
  const trigger = screen.getByRole("button", { name: `${row.title} actions` });
  vi.spyOn(trigger, "getClientRects").mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  await fireEvent.click(trigger);

  return screen.findByRole("menu");
};

const replyNodes = (content: JSONContent): readonly JSONContent[] =>
  content.content?.[0]?.content ?? [];

beforeEach(() => {
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => [],
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
});

describe("PostResourceRow GitHub file", () => {
  it("shows a short commit, the path with its file name set apart, and the repository", async () => {
    await renderRow({ row: FILE });

    const link = screen.getByRole("link");
    const text = link.textContent?.replace(/\s+/gu, " ").trim() ?? "";

    expect(text).toContain("18b4a77");
    expect(text).not.toContain("18b4a776e2a51d1cd7368cb73fc3510b4843a994");
    expect(text).toContain("apps/background-jobs/src/memory/");
    expect(text).toContain("reintersect/reintersect");
    expect(screen.getByText("profile.ts").classList.contains("text-foreground")).toBe(true);
    expect(
      screen
        .getByText("apps/background-jobs/src/memory/")
        .classList.contains("text-muted-foreground"),
    ).toBe(true);
    expect(screen.getByText("18b4a77").classList.contains("font-mono")).toBe(true);
  });
});

describe("PostResourceRow call", () => {
  it.each([
    { url: CALL.url, mobile: false },
    { url: CALL.url, mobile: true },
    {
      url: "/circles/platform/conversation/post_runbook/call/call-1/summary?segment=4#transcript",
      mobile: false,
    },
  ])(
    "opens an internal call in the current context from its row and menu: %s",
    async ({ url, mobile }) => {
      if (mobile) {
        vi.stubGlobal("matchMedia", (query: string) => ({
          matches: query.includes("767"),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }));
      }
      await renderRow({ row: { ...CALL, url, details: undefined }, composer: false });

      const link = screen.getByRole("link");
      const clicked = vi.fn((event: MouseEvent) => event.preventDefault());
      link.addEventListener("click", clicked);
      expect(link.getAttribute("href")).toBe(url);
      expect(link.getAttribute("target")).toBeNull();
      expect(link.getAttribute("rel")).toBeNull();

      await fireEvent.click(link);
      expect(clicked).toHaveBeenCalledTimes(1);
      const trigger = screen.getByRole("button", { name: `${CALL.title} actions` });
      vi.spyOn(trigger, "getClientRects").mockReturnValue([
        new DOMRect(),
      ] as unknown as DOMRectList);
      await fireEvent.click(trigger);
      await fireEvent.click(
        await screen.findByRole(mobile ? "button" : "menuitem", { name: "Open conversation" }),
      );

      expect(clicked).toHaveBeenCalledTimes(2);
      expect(openExternal).not.toHaveBeenCalled();
    },
  );

  it("distinguishes calls with the same saved title using their recap and duration", async () => {
    render(PostResourceRowTest, {
      row: CALL,
      composer: false,
      referenceResult: () => ({ current: CALL_RECORD, details: STORY_COMPLETE }),
    });
    render(PostResourceRowTest, {
      row: {
        ...CALL,
        externalRef: "reintersect:call:call-2",
        url: CALL.url.replace("call-1", "call-2"),
        details: {
          ...CALL.details,
          identifier: "call-2",
          url: CALL.url.replace("call-1", "call-2"),
        },
      },
      composer: false,
      referenceResult: () => ({
        current: {
          ...CALL_RECORD,
          durationSeconds: 720,
          summary: { headline: "First call feature walkthrough" },
        },
        details: STORY_COMPLETE,
      }),
    });
    await tick();

    const first = screen.getByRole("link", { name: /Connect walkthrough and migration debugging/ });
    const second = screen.getByRole("link", { name: /First call feature walkthrough/ });
    expect(first.textContent).toMatch(/Sep 30.*52m/s);
    expect(second.textContent).toMatch(/Sep 30.*12m/s);
    expect(first.getAttribute("href")).toBe(CALL.url);
    expect(second.getAttribute("href")).toContain("call-2/summary");
  });

  it("keeps the call title and available metadata when no recap headline exists", async () => {
    render(PostResourceRowTest, {
      row: CALL,
      composer: false,
      referenceResult: () => ({
        current: { ...CALL_RECORD, summary: null, durationSeconds: null },
        details: STORY_COMPLETE,
      }),
    });
    await tick();

    expect(screen.getByRole("link", { name: /Calls rollout/ }).textContent).toContain("Sep 30");
    expect(screen.queryByText("52m")).toBeNull();
  });

  it.each([
    [STORY_UNKNOWN, "Calls rollout"],
    [STORY_ERRORED, "Calls rollout"],
    [STORY_COMPLETE, "Private call"],
  ])("does not invent call metadata for an unavailable query", async (details, label) => {
    render(PostResourceRowTest, {
      row: CALL,
      composer: false,
      referenceResult: () => ({ current: undefined, details }),
    });
    await tick();

    expect(screen.getByRole("link", { name: label })).toBeTruthy();
    expect(screen.queryByText("52m")).toBeNull();
  });
});

describe("PostResourceRow insert into reply", () => {
  it("offers the insert above Copy link when the row resolves to a reference", async () => {
    await renderRow();

    const menu = await openMenu(ISSUE);
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());

    expect(menu.textContent).toContain("Insert into reply");
    expect(items).toEqual(["Open in Linear", "Insert into reply", "Copy link"]);
  });

  it("keeps the insert away when no reply composer is registered", async () => {
    await renderRow({ composer: false });

    const menu = await openMenu(ISSUE);

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Insert into reply");
  });

  it("keeps the insert away from a row whose link is not a reference", async () => {
    await renderRow({ row: UNRESOLVABLE });

    const menu = await openMenu(UNRESOLVABLE);

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Insert into reply");
  });

  it.each(["dropdown", "context", "mobile"])(
    "writes the reference into the reply under the name the conversation saved via %s",
    async (mode) => {
      if (mode === "mobile") {
        vi.stubGlobal("matchMedia", (query: string) => ({
          matches: query.includes("767"),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }));
      }
      const harness = await renderRow({ row: { ...ISSUE, savedTitle: "Replica reset runbook" } });

      const trigger = screen.getByRole("button", { name: `${ISSUE.title} actions` });
      vi.spyOn(trigger, "getClientRects").mockReturnValue([
        new DOMRect(),
      ] as unknown as DOMRectList);
      if (mode === "context") await fireEvent.contextMenu(trigger);
      else await fireEvent.click(trigger);
      const actionRole = mode === "mobile" ? "button" : "menuitem";
      await fireEvent.click(await screen.findByRole(actionRole, { name: "Insert into reply" }));
      await waitFor(() => expect(replyNodes(harness.replyContent())).toHaveLength(2));
      await tick();

      expect(replyNodes(harness.replyContent())).toEqual([
        {
          type: "externalReference",
          attrs: {
            provider: "linear",
            identifier: "PLT-418",
            url: ISSUE.url,
            title: "Replica reset runbook",
          },
        },
        { type: "text", text: " " },
      ]);
      await waitFor(() => {
        expect(screen.queryByRole(mode === "mobile" ? "dialog" : "menu")).toBeNull();
        expect(document.activeElement).toBe(document.querySelector(".tiptap[contenteditable]"));
      });
      expect(capture).toHaveBeenCalledWith("external_reference_inserted", {
        provider: "linear",
        source: "resource_ledger",
        display: "chip",
      });
    },
  );

  it("falls back to the record's title when the saved name is blank", async () => {
    const harness = await renderRow({ row: { ...ISSUE, savedTitle: "  " } });

    await openMenu(ISSUE);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(replyNodes(harness.replyContent())[0]).toEqual({
      type: "externalReference",
      attrs: { provider: "linear", identifier: "PLT-418", url: ISSUE.url, title: ISSUE.title },
    });
  });
});

describe("PostResourceRow web and Reintersect rows", () => {
  it("leads a web row with the page host and opens it as a link", async () => {
    await renderRow({ row: WEB_PAGE });

    const link = screen.getByRole("link");
    const text = link.textContent?.replace(/\s+/gu, " ").trim() ?? "";

    expect(text).toBe("vercel.com AI SDK 6");
    expect(link.getAttribute("href")).toBe(WEB_PAGE.url);
    expect(link.getAttribute("target")).toBe("_blank");

    await openMenu(WEB_PAGE);

    expect(screen.getAllByRole("menuitem")[0]?.textContent?.trim()).toBe("Open link");
    await fireEvent.click(screen.getByRole("menuitem", { name: "Open link" }));
    expect(openExternal).toHaveBeenCalledWith(WEB_PAGE.url);
  });

  it("leads a Reintersect row with its title and never its id or kind", async () => {
    await renderRow({ row: DECISION });

    const link = screen.getByRole("link");

    expect(link.textContent).not.toContain("Decision ");
    expect(link.textContent).toContain(DECISION.title);
    expect(link.textContent).not.toContain("decision_alarm");

    await openMenu(DECISION);

    expect(screen.getAllByRole("menuitem")[0]?.textContent?.trim()).toBe("Open decision");
  });

  it("names a person the reader can't see without calling them private", async () => {
    await renderRow({ row: PERSON });

    const link = screen.getByRole("link");

    expect(link.textContent).toContain("Person unavailable");
    expect(link.textContent).not.toContain("Private person");
    expect(link.textContent).not.toContain("Grace Hopper");

    await openMenu({ ...PERSON, title: "Person unavailable" });

    expect(screen.getAllByRole("menuitem")[0]?.textContent?.trim()).toBe("Message");
  });

  it("draws the provider glyph instead of an integration logo", async () => {
    await renderRow({ row: WEB_PAGE });

    expect(screen.getByRole("link").querySelector("svg")).not.toBeNull();
  });
});
