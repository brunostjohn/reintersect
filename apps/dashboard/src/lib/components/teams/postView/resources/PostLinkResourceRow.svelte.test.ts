import type { JSONContent } from "@tiptap/core";
import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PostLinkResourceRowTest from "./PostLinkResourceRow.test.svelte";
import PostLinkResourceRowPlayground from "./PostLinkResourceRowPlayground.svelte";

const capture = vi.hoisted(() => vi.fn());
const copyTextToClipboard = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard,
}));

interface LinkRowHarness {
  replyContent: () => JSONContent;
  insertAgentConversation: () => boolean;
}

const MENTIONS: PostLinkRowData = {
  circleEmoji: "🛠️",
  circleName: "Platform",
  direction: "mentions",
  fromPostId: "post-source",
  href: "/circles/platform/conversation/post-runbook",
  id: "link-mentions",
  kind: "mention",
  postId: "post-runbook",
  reason: null,
  score: 0,
  title: "Write the manual replica reset runbook",
  toPostId: "post-runbook",
};

const MENTIONED_IN: PostLinkRowData = {
  ...MENTIONS,
  circleName: "All Hands",
  direction: "mentionedIn",
  fromPostId: "post-planning",
  id: "link-mentioned-in",
  postId: "post-planning",
  title: "Summer planning",
  toPostId: "post-source",
};

const RELATED: PostLinkRowData = {
  ...MENTIONS,
  circleName: "Billing",
  direction: "related",
  id: "link-related",
  kind: "similar",
  postId: "post-dunning",
  reason: "Invoice dunning after the Klipy migration",
  score: 0.8,
  title: "Duplicate invoices",
  toPostId: "post-dunning",
};

const renderRows = async (rows: readonly PostLinkRowData[], canManage = false) => {
  render(PostLinkResourceRowPlayground, { rows, canManage });
  await tick();
};

afterEach(cleanup);

describe("PostLinkResourceRow", () => {
  it("shows the circle, the title and the direction on the chip", async () => {
    await renderRows([MENTIONS, MENTIONED_IN, RELATED]);

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      MENTIONS.href,
      MENTIONED_IN.href,
      RELATED.href,
    ]);
    expect(screen.queryByText("Platform")).not.toBeNull();
    expect(screen.queryByText(MENTIONS.title)).not.toBeNull();
    expect(screen.getAllByText("Mentions")).toHaveLength(1);
    expect(screen.getAllByText("Mentioned in")).toHaveLength(1);
    expect(screen.getAllByText("Related")).toHaveLength(1);
  });

  it("says why the row is here on every chip, and adds the reason for a derived row", async () => {
    await renderRows([MENTIONS, MENTIONED_IN, RELATED]);

    const labels = screen
      .getAllByText(/Mentions|Mentioned in|Related/)
      .map(
        (chip) =>
          chip.closest("[aria-label]")?.getAttribute("aria-label") ??
          chip.getAttribute("aria-label"),
      );

    expect(labels).toEqual([
      "Mentions: This conversation mentions it.",
      "Mentioned in: It mentions this conversation.",
      `Related: No one linked it. Reintersect matched it to this conversation. ${RELATED.reason}`,
    ]);
  });

  it("tones the chip by kind, leaving direction to the label", async () => {
    await renderRows([MENTIONS, MENTIONED_IN, RELATED]);

    const tones = screen
      .getAllByRole("button", { name: /Mentions|Mentioned in|Related/ })
      .map((chip) => chip.className);

    expect(tones[0]).toContain("bg-muted-foreground/15");
    expect(tones[1]).toBe(tones[0]);
    expect(tones[2]).toContain("bg-amber-500/15");
  });

  it("offers Unlink only to a viewer who can manage the conversation", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await renderRows([RELATED]);
    expect(screen.getAllByRole("button", { name: /actions/ })).toHaveLength(1);

    cleanup();
    await renderRows([RELATED], true);
    expect(screen.getAllByRole("button", { name: /actions/ })).toHaveLength(1);

    consoleError.mockRestore();
  });

  it("shows the explanation in the row and the full sentence on the chip's hover card", async () => {
    await renderRows([RELATED]);

    expect(screen.queryByTitle(RELATED.reason ?? "")).not.toBeNull();

    await fireEvent.pointerEnter(screen.getByRole("button", { name: /Related/ }));

    await waitFor(() =>
      expect(screen.getAllByText(RELATED.reason ?? "").length).toBeGreaterThan(1),
    );
  });

  it("keeps a dismissed row out of the list", async () => {
    await renderRows([MENTIONS, RELATED], true);

    expect(screen.getAllByRole("link")).toHaveLength(2);

    cleanup();
    await renderRows([MENTIONS], true);

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText(RELATED.title)).toBeNull();
  });
});

const renderRow = async (props: { row?: PostLinkRowData; composer?: boolean } = {}) => {
  const { component } = render(PostLinkResourceRowTest, { row: MENTIONS, ...props });
  await tick();

  return component as unknown as LinkRowHarness;
};

const openMenu = async (row: PostLinkRowData) => {
  await fireEvent.click(screen.getByRole("button", { name: `${row.title} actions` }));

  return screen.findByRole("menu");
};

const replyNodes = (content: JSONContent): readonly JSONContent[] =>
  content.content?.[0]?.content ?? [];

describe("PostLinkResourceRow insert into reply and copy link", () => {
  it("offers the insert above Copy link once a reply composer is registered", async () => {
    await renderRow();

    await openMenu(MENTIONS);

    expect(screen.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
      "Open",
      "Insert into reply",
      "Copy link",
    ]);
  });

  it("keeps the insert away when no reply composer is registered", async () => {
    await renderRow({ composer: false });

    const menu = await openMenu(MENTIONS);

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Insert into reply");
  });

  it("writes the linked conversation into the reply as a mention", async () => {
    const harness = await renderRow();

    await openMenu(MENTIONS);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(replyNodes(harness.replyContent())).toEqual([
      {
        type: "mention",
        attrs: {
          itemType: "post",
          id: MENTIONS.postId,
          text: MENTIONS.title,
          emoji: MENTIONS.circleEmoji,
          contextLabel: MENTIONS.circleName,
        },
      },
      { type: "text", text: " " },
    ]);
    expect(capture).toHaveBeenCalledWith("post_link_inserted", {
      kind: "post",
      source: "resource_ledger",
    });
  });

  it("writes an agent conversation into the reply as its own mention", async () => {
    const harness = await renderRow();

    expect(harness.insertAgentConversation()).toBe(true);
    await tick();

    expect(replyNodes(harness.replyContent())[0]).toEqual({
      type: "mention",
      attrs: {
        itemType: "agentConversation",
        id: "conversation-9",
        text: "Replica drift triage",
        emoji: null,
        contextLabel: null,
      },
    });
  });

  it("copies the conversation's absolute Reintersect link", async () => {
    await renderRow();

    await openMenu(MENTIONS);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Copy link" }));

    await waitFor(() =>
      expect(copyTextToClipboard).toHaveBeenCalledWith(`${window.location.origin}${MENTIONS.href}`),
    );
  });
});
