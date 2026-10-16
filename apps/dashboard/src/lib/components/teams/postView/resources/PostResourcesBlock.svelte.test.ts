import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type PostResourcesBlock from "./PostResourcesBlock.svelte";
import type { LinkedResource } from "./types";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { type ComponentProps, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PostResourcesBlockTest from "./PostResourcesBlock.test.svelte";
import { RESOURCE_CHIPS } from "./resourceChip";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

interface RowOptions {
  readonly provider: IntegrationProviderValue;
  readonly externalRef: string;
  readonly title: string;
  readonly savedTitle?: string | null;
  readonly state?: string | null;
  readonly details?: NonNullable<LinkedResource["resource"]>["details"];
  readonly syncedAt?: number | null;
}

const binding = ({ provider, externalRef, savedTitle }: RowOptions): LinkedResource => ({
  id: `post-resource-${externalRef}`,
  organizationId: "organization-1",
  postId: "post-linked",
  provider,
  externalRef,
  boundBy: "post",
  nodeTitle: savedTitle ?? null,
  score: null,
  reason: null,
  dismissedAt: null,
  dismissedById: null,
  createdAt: 0,
  updatedAt: 0,
  resource: undefined,
});

const linkedRow = (options: RowOptions): LinkedResource => ({
  ...binding(options),
  resource: {
    id: `connector-resource-${options.externalRef}`,
    organizationId: "organization-1",
    provider: options.provider,
    externalRef: options.externalRef,
    url: `https://example.com/${encodeURIComponent(options.externalRef)}`,
    title: options.title,
    description: "",
    state: options.state ?? null,
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: options.details ?? { _tag: "github" },
    syncedAt: options.syncedAt === undefined ? 0 : options.syncedAt,
    resolveAttemptedAt: null,
    resolveAttempts: 0,
    goneAt: null,
    restricted: false,
    webPageId: null,
    createdAt: 0,
    updatedAt: 0,
  },
});

const relatedRow = (options: RowOptions): LinkedResource => ({
  ...linkedRow(options),
  boundBy: "related",
  score: 0.5,
  reason: "Decided the replica window this conversation is asking about",
});

const boundRow = (options: RowOptions, boundBy: LinkedResource["boundBy"]): LinkedResource => ({
  ...linkedRow(options),
  boundBy,
});

const PULL_REQUEST = {
  provider: "Github" as const,
  externalRef: "github:pr:reintersect/dashboard#1612",
  title: "Keep the replica lag alarm under two minutes",
  state: "open",
  details: { _tag: "github", kind: "pull_request", draft: true },
};

const ISSUE = {
  provider: "Linear" as const,
  externalRef: "linear:issue:PLT-418",
  title: "Write the manual replica reset runbook",
  state: "In Progress",
};

const MEETING = {
  provider: "Granola" as const,
  externalRef: "granola:meeting:not_789rW52nBkwW6k:2026-09-10",
  title: "Michael Lopp and Fabia",
  state: null,
  details: { _tag: "granola", folderIds: [] },
};

const PROJECT = {
  provider: "Linear" as const,
  externalRef: "linear:project:d7a104593844",
  title: "Agents",
  state: null,
};

const CYCLE = {
  provider: "Linear" as const,
  externalRef: "linear:cycle:ENG-12",
  title: "ENG cycle 12",
  state: null,
};

type BlockProps = ComponentProps<typeof PostResourcesBlock>;

const blockProps = {
  postId: "post-resources",
  linked: [],
  related: [],
  canManage: false,
  onunlink: () => undefined,
} satisfies BlockProps;

const renderBlock = async (props: Partial<BlockProps>) => {
  render(PostResourcesBlockTest, { ...blockProps, ...props });
  await tick();
};

const heading = () => screen.getByRole("button", { name: /Resources/ });

const openRowMenu = async (title: string) => {
  await fireEvent.click(screen.getByRole("button", { name: `${title} actions` }));

  return screen.findByRole("menu");
};

afterEach(cleanup);

describe("PostResourcesBlock", () => {
  it("stays away when nothing is linked and nothing is related", async () => {
    await renderBlock({ postId: "post-nothing", linked: [], related: [] });

    expect(screen.queryByRole("button", { name: /Resources/ })).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("leaves the count off a lone row", async () => {
    await renderBlock({ postId: "post-single", linked: [linkedRow(PULL_REQUEST)], related: [] });

    expect(heading().textContent?.trim()).toBe("Resources");
  });

  it("names a Granola meeting by its day and never shows the note id", async () => {
    await renderBlock({ postId: "post-meeting", linked: [linkedRow(MEETING)], related: [] });

    expect(screen.getByText("10 Sept 2026")).toBeTruthy();
    expect(screen.getByText(MEETING.title)).toBeTruthy();
    expect(screen.queryByText(/not_/u)).toBeNull();
    expect(screen.queryByText("Notes")).toBeNull();
  });

  it("counts the linked rows and the related rows together once there are two", async () => {
    await renderBlock({
      postId: "post-counted",
      linked: [linkedRow(PULL_REQUEST)],
      related: [relatedRow(ISSUE)],
    });

    expect(heading().textContent?.trim()).toBe("Resources (2)");
  });

  it("opens a short ledger on sight", async () => {
    await renderBlock({
      postId: "post-short",
      linked: Array.from({ length: 3 }, (_, index) =>
        linkedRow({ ...PULL_REQUEST, externalRef: `github:pr:reintersect/dashboard#${index}` }),
      ),
      related: [],
    });

    expect(heading().getAttribute("data-state")).toBe("open");
  });

  it("folds a long ledger away until someone asks", async () => {
    await renderBlock({
      postId: "post-long",
      linked: Array.from({ length: 4 }, (_, index) =>
        linkedRow({ ...PULL_REQUEST, externalRef: `github:pr:reintersect/dashboard#${index}` }),
      ),
      related: [],
    });

    expect(heading().getAttribute("data-state")).toBe("closed");
  });

  it("keeps the first decision when more rows arrive", async () => {
    const { rerender } = render(PostResourcesBlockTest, {
      ...blockProps,
      postId: "post-growing",
      linked: [linkedRow(PULL_REQUEST)],
    });

    await tick();
    expect(heading().getAttribute("data-state")).toBe("open");

    await rerender({
      ...blockProps,
      postId: "post-growing",
      linked: Array.from({ length: 12 }, (_, index) =>
        linkedRow({ ...PULL_REQUEST, externalRef: `github:pr:reintersect/dashboard#${index}` }),
      ),
    });

    expect(heading().getAttribute("data-state")).toBe("open");
  });

  it("puts the linked rows first, each with its relation pill and reference", async () => {
    await renderBlock({
      postId: "post-ordered",
      linked: [linkedRow(ISSUE)],
      related: [relatedRow(PULL_REQUEST)],
    });

    const links = screen.getAllByRole("link");

    expect(links[0]?.textContent).toContain("PLT-418");
    expect(links[1]?.textContent).toContain("#1612");
    expect(links[1]?.textContent).toContain("reintersect/dashboard");
    expect(screen.getByText("Linked")).toBeTruthy();
    expect(screen.getByText("Related")).toBeTruthy();
  });

  it("names how each linked row came to be here", async () => {
    await renderBlock({
      postId: "post-bound-by",
      linked: [linkedRow(PULL_REQUEST), boundRow(ISSUE, "tool"), boundRow(MEETING, "write_back")],
      related: [],
    });

    expect(screen.getByText("Linked")).toBeTruthy();
    expect(screen.getByText("Links here")).toBeTruthy();
    expect(screen.getByText("Commented")).toBeTruthy();
  });

  it("uses the canonical GitHub pull request state", async () => {
    await renderBlock({ linked: [linkedRow(PULL_REQUEST)], related: [] });

    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.queryByText("Open")).toBeNull();
  });

  it("names the state of the rows that carry one", async () => {
    await renderBlock({
      postId: "post-states",
      linked: [
        linkedRow({ ...PULL_REQUEST, state: "merged" }),
        linkedRow({ ...ISSUE, state: null }),
      ],
      related: [],
    });

    expect(screen.getByText("Merged")).toBeTruthy();
    expect(screen.queryByText("In Progress")).toBeNull();
  });

  it("captures the shown event once for a post, however often it renders", async () => {
    const props = {
      postId: "post-shown-once",
      linked: [linkedRow(PULL_REQUEST)],
      related: [relatedRow(ISSUE)],
    };

    await renderBlock(props);
    await renderBlock(props);

    expect(capture).toHaveBeenCalledExactlyOnceWith("post_resources_shown", {
      post_id: "post-shown-once",
      linked_count: 1,
      related_count: 1,
      mention_count: 0,
      related_post_count: 0,
    });
  });

  it("captures a row click with its group and its provider", async () => {
    await renderBlock({
      postId: "post-clicked",
      linked: [linkedRow(PULL_REQUEST)],
      related: [relatedRow(ISSUE)],
    });

    await fireEvent.click(screen.getByRole("link", { name: /Write the manual replica reset/ }));

    expect(capture).toHaveBeenCalledWith("post_resource_clicked", {
      post_id: "post-clicked",
      group: "related",
      provider: "Linear",
    });

    await fireEvent.click(screen.getByRole("link", { name: /Keep the replica lag alarm/ }));

    expect(capture).toHaveBeenCalledWith("post_resource_clicked", {
      post_id: "post-clicked",
      group: "linked",
      provider: "Github",
    });
  });

  it("shows the rows it has and never a placeholder for rows that may never arrive", async () => {
    await renderBlock({
      postId: "post-awaiting-related",
      linked: [linkedRow(PULL_REQUEST)],
      related: [],
    });

    expect(screen.getByText(PULL_REQUEST.title)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(heading().textContent?.trim()).toBe("Resources");
  });

  it("names a row by its reference and drops the link while its record is missing", async () => {
    await renderBlock({
      postId: "post-unsynchronized",
      linked: [binding(PULL_REQUEST)],
      related: [],
    });

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("#1612")).toBeTruthy();
    expect(screen.getByText("Not synced yet")).toBeTruthy();
    expect(screen.queryByText(PULL_REQUEST.title)).toBeNull();
    expect(screen.queryByRole("button", { name: /actions/ })).toBeNull();
  });

  it("names a Linear project and cycle without the id Linear filed them under", async () => {
    await renderBlock({
      postId: "post-linear-addressed",
      linked: [linkedRow(PROJECT), linkedRow(CYCLE)],
      related: [],
    });

    expect(screen.getByText("Agents")).toBeTruthy();
    expect(screen.getByText("ENG cycle 12")).toBeTruthy();
    expect(document.body.textContent).not.toContain("d7a104593844");
    expect(document.body.textContent).not.toContain("ENG-12");
  });

  it("says a Linear project is not synced yet where its id would have been", async () => {
    await renderBlock({
      postId: "post-linear-project-unsynchronized",
      linked: [binding(PROJECT)],
      related: [],
    });

    expect(screen.getByText("Not synced yet")).toBeTruthy();
    expect(document.body.textContent).not.toContain("d7a104593844");
  });

  it("offers only Unlink on a row whose record is missing", async () => {
    await renderBlock({
      postId: "post-unsynchronized-manage",
      canManage: true,
      linked: [binding(PULL_REQUEST)],
      related: [],
    });

    const menu = await openRowMenu("#1612");

    expect(menu.textContent).not.toContain("Open in GitHub");
    expect(menu.textContent).not.toContain("Copy link");
    expect(menu.textContent).toContain("Unlink");
  });

  it("says a placeholder record is not synced yet instead of repeating the reference", async () => {
    await renderBlock({
      postId: "post-placeholder",
      linked: [
        linkedRow({
          ...PULL_REQUEST,
          title: "Pull request reintersect/dashboard#1612",
          state: null,
          syncedAt: null,
        }),
      ],
      related: [],
    });

    expect(screen.getByText("Not synced yet")).toBeTruthy();
    expect(screen.queryByText("Pull request reintersect/dashboard#1612")).toBeNull();
    expect(screen.getByRole("link")).toBeTruthy();
  });

  it("names the title this conversation saved once the record drifted from it", async () => {
    await renderBlock({
      postId: "post-saved-title",
      linked: [linkedRow({ ...PULL_REQUEST, savedTitle: "Cap the replica lag alarm" })],
      related: [],
    });

    expect(screen.getByText(PULL_REQUEST.title)).toBeTruthy();
    expect(screen.queryByText(/Saved in this conversation as/)).toBeNull();

    await fireEvent.pointerEnter(screen.getByRole("button", { name: /Linked/ }));

    await waitFor(() =>
      expect(
        screen.getByText("Saved in this conversation as: Cap the replica lag alarm"),
      ).toBeTruthy(),
    );
  });

  it("says nothing about a saved title that still reads as the record's", async () => {
    await renderBlock({
      postId: "post-saved-title-unchanged",
      linked: [linkedRow({ ...PULL_REQUEST, savedTitle: `  ${PULL_REQUEST.title}  ` })],
      related: [],
    });

    await fireEvent.pointerEnter(screen.getByRole("button", { name: /Linked/ }));

    await waitFor(() => expect(screen.getByText(RESOURCE_CHIPS.linked.detail)).toBeTruthy());
    expect(screen.queryByText(/Saved in this conversation as/)).toBeNull();
  });

  it("keeps the row menu visible without hovering", async () => {
    await renderBlock({
      postId: "post-menu-visible",
      linked: [linkedRow(PULL_REQUEST)],
      related: [],
    });

    const trigger = screen.getByRole("button", { name: `${PULL_REQUEST.title} actions` });

    expect(trigger.getAttribute("data-resource-menu")).not.toBeNull();
    expect(trigger.className).not.toMatch(/opacity-0/);
  });

  it("offers Unlink only to a viewer who may manage the conversation", async () => {
    await renderBlock({
      postId: "post-read-only",
      linked: [linkedRow(PULL_REQUEST)],
      related: [],
    });

    const menu = await openRowMenu(PULL_REQUEST.title);

    expect(menu.textContent).toContain("Open in GitHub");
    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Unlink");
  });

  it("hands Unlink the row it belongs to", async () => {
    const onunlink = vi.fn();

    await renderBlock({
      postId: "post-manage",
      canManage: true,
      onunlink,
      linked: [],
      related: [relatedRow(ISSUE)],
    });

    await openRowMenu(ISSUE.title);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Unlink" }));

    expect(onunlink).toHaveBeenCalledWith(
      expect.objectContaining({ externalRef: ISSUE.externalRef, group: "related" }),
    );
  });

  it("opens the same actions on a right click", async () => {
    await renderBlock({
      postId: "post-context-menu",
      canManage: true,
      linked: [linkedRow(PULL_REQUEST)],
      related: [],
    });

    await fireEvent.contextMenu(screen.getByRole("link", { name: /Keep the replica lag alarm/ }), {
      clientX: 24,
      clientY: 24,
    });

    const menu = await screen.findByRole("menu");

    expect(menu.textContent).toContain("Open in GitHub");
    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).toContain("Unlink");
  });
});
