import type { MessageAttachment } from "$lib/components/agents/model";
import { ImageGallery } from "@reintersect/ui/image-gallery";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./AssetRefHarness.test.svelte";

interface ZeroQueryStub {
  current: Record<string, unknown> | undefined;
  error: unknown;
  notFound: boolean;
}

const zeroMock = vi.hoisted(() => {
  const query: ZeroQueryStub = { current: undefined, error: undefined, notFound: false };

  return {
    byId: vi.fn((args: { id: string }) => ({ args })),
    myCircles: () => ({ circles: true }),
    multiSearch: vi.fn<() => Promise<{ hits: unknown[] }>>(() => Promise.resolve({ hits: [] })),
    query,
    players: { has: vi.fn((_assetId: string) => false), seekTo: vi.fn() },
  };
});

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/tiptap-svelte")>()),
  useVideoPlayerRegistry: () => zeroMock.players,
}));

vi.mock("$lib/effect", () => ({
  AgentAttachmentClient: {},
  eq: { mutationOptions: (options: unknown) => options },
}));

vi.mock("@reintersect/zero", () => ({
  queries: { circles: { myCircles: zeroMock.myCircles }, files: { byId: zeroMock.byId } },
}));

vi.mock("$lib/search/meiliClient", () => ({
  getMeilisearchClient: () => ({ multiSearch: zeroMock.multiSearch }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ meilisearchToken: "tenant-token", userId: "user_1" }),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: () => zeroMock.query,
}));

vi.mock("$lib/components/zero", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: (query: () => unknown) => {
    const materialized = query();

    return materialized !== null && typeof materialized === "object" && "circles" in materialized
      ? { current: [], error: undefined, notFound: false }
      : zeroMock.query;
  },
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const report: MessageAttachment = {
  id: "attachment_1",
  position: 0,
  fileUpload: {
    id: "file_1",
    fileName: "report.pdf",
    mimeType: "application/pdf",
    fileSize: 4096,
    pageCount: 12,
  },
};

const clip: MessageAttachment = {
  id: "attachment_2",
  position: 1,
  fileUpload: {
    id: "file_v",
    fileName: "demo.mp4",
    mimeType: "video/mp4",
    fileSize: 8192,
    pageCount: null,
  },
};

beforeEach(() => {
  zeroMock.players.has.mockReset();
  zeroMock.players.has.mockReturnValue(false);
  zeroMock.players.seekTo.mockReset();
  zeroMock.multiSearch.mockReset();
  zeroMock.multiSearch.mockResolvedValue({ hits: [] });
  zeroMock.query.current = undefined;
  zeroMock.query.error = undefined;
  zeroMock.query.notFound = false;
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe("MdxAssetRef", () => {
  it("names a same-message attachment with its page and links to it on this page", async () => {
    render(Harness, {
      content: 'Churn fell. <AssetRef assetId="file_1" page="4" label="Churn table" />',
      attachments: [report],
    });

    const chip = await screen.findByRole("link", { name: /report\.pdf/ });

    expect(chip.getAttribute("href")).toBe("#asset-file_1-p4");
    expect(chip.textContent).toContain("p. 4");
    expect(chip.textContent).toContain("Churn table");
    expect(zeroMock.byId).not.toHaveBeenCalled();
  });

  it("resolves a file through Zero and links to its conversation", async () => {
    zeroMock.query.current = {
      id: "file_9",
      fileName: "notes.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      agentConversationId: "conversation_1",
    };
    render(Harness, { content: 'See <AssetRef assetId="file_9" page="2" />', attachments: [] });

    const chip = await screen.findByRole("link", { name: /notes\.docx/ });

    expect(chip.getAttribute("href")).toBe("/agents/conversation_1#asset-file_9-p2");
    expect(zeroMock.byId).toHaveBeenCalledWith({ id: "file_9" });
    expect(zeroMock.multiSearch).not.toHaveBeenCalled();
  });

  it("renders only the label while the file is loading", async () => {
    render(Harness, {
      content: 'See <AssetRef assetId="file_9" label="Pricing sheet" />',
      attachments: [],
    });

    await screen.findByText("Pricing sheet");

    expect(screen.queryByRole("link")).toBeNull();
  });

  it("resolves a post reply file through the assets index when Zero cannot see it", async () => {
    zeroMock.query.notFound = true;
    zeroMock.multiSearch.mockResolvedValue({
      hits: [
        {
          id: "file_9",
          kind: "pdf",
          fileName: "roadmap.pdf",
          mimeType: "application/pdf",
          source: "reply",
          teamId: "team_1",
          postId: { id: "post_1", circle: { id: "team_1", name: "Growth", slug: "growth" } },
          commentId: "reply_1",
          _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 1 },
        },
      ],
    });
    render(Harness, { content: 'See <AssetRef assetId="file_9" page="3" />', attachments: [] });

    const chip = await screen.findByRole("link", { name: /roadmap\.pdf/ });

    expect(chip.getAttribute("href")).toBe(
      "/circles/growth/conversation/post_1#reply-reply_1-asset-file_9-p3",
    );
    expect(zeroMock.multiSearch).toHaveBeenCalledTimes(1);
  });

  it("falls back to muted text when every source misses the file", async () => {
    zeroMock.query.notFound = true;
    render(Harness, { content: 'See <AssetRef assetId="file_9" />', attachments: [] });

    const fallback = await screen.findByText("Unavailable file");

    expect(fallback.className).toContain("text-muted-foreground");
    expect(screen.queryByRole("link")).toBeNull();
    expect(zeroMock.multiSearch).toHaveBeenCalledTimes(1);
  });

  it("opens a file registered on the page in place and reports a citation", async () => {
    const gallery = new ImageGallery("agent_chat");
    const card = document.createElement("div");
    document.body.append(card);
    gallery.attachDocument(() =>
      [0, 1].map((page) => ({
        src: "",
        alt: `Page ${page + 1}`,
        width: 600,
        height: 800,
        document: {
          fileId: "file_1",
          fileName: "report.pdf",
          kind: "pdf" as const,
          page,
          pageCount: 2,
        },
      })),
    )(card);
    flushSync();
    const analytics = vi.fn();
    render(Harness, {
      content: 'Churn fell. <AssetRef assetId="file_1" page="2" />',
      attachments: [report],
      gallery,
      analytics,
    });

    await fireEvent.click(await screen.findByRole("link", { name: /report\.pdf/ }));

    expect(gallery.request?.opener).toBe(card);
    expect(gallery.request?.key.endsWith(":1")).toBe(true);
    expect(analytics).toHaveBeenCalledWith({
      event: "file_preview_opened",
      properties: { kind: "pdf", source: "agent_chat", trigger: "citation" },
    });
  });

  it("cites a video moment with its timestamp and seeks a mounted player in place", async () => {
    zeroMock.players.has.mockReturnValue(true);
    render(Harness, {
      content: 'The demo starts here. <AssetRef assetId="file_v" time="83" />',
      attachments: [clip],
    });

    const chip = await screen.findByRole("link", { name: /demo\.mp4/ });

    expect(chip.textContent).toContain("1:23");
    expect(chip.getAttribute("title")).toBe("Play demo.mp4 at 1:23");
    expect(chip.getAttribute("href")).toBe("?video=file_v&t=83");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    chip.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(zeroMock.players.has).toHaveBeenCalledWith("file_v");
    expect(zeroMock.players.seekTo).toHaveBeenCalledWith("file_v", 83_000, {
      play: true,
      source: "moment_chip",
    });
  });

  it("links a moment in another agent conversation with the video params", async () => {
    zeroMock.query.current = {
      id: "file_9",
      fileName: "walkthrough.mov",
      mimeType: "video/quicktime",
      agentConversationId: "conversation_1",
    };
    render(Harness, { content: 'See <AssetRef assetId="file_9" time="5" />', attachments: [] });

    const chip = await screen.findByRole("link", { name: /walkthrough\.mov/ });

    expect(chip.getAttribute("href")).toBe("/agents/conversation_1?video=file_9&t=5");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    chip.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(false);
    expect(zeroMock.players.seekTo).not.toHaveBeenCalled();
  });

  it("links a moment in a post reply with the video params and the reply hash", async () => {
    zeroMock.query.notFound = true;
    zeroMock.multiSearch.mockResolvedValue({
      hits: [
        {
          id: "file_9",
          kind: "video",
          fileName: "standup.mp4",
          mimeType: "video/mp4",
          source: "reply",
          teamId: "team_1",
          postId: { id: "post_1", circle: { id: "team_1", name: "Growth", slug: "growth" } },
          commentId: "reply_1",
          _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 1 },
        },
      ],
    });
    render(Harness, { content: 'See <AssetRef assetId="file_9" time="61" />', attachments: [] });

    const chip = await screen.findByRole("link", { name: /standup\.mp4/ });

    expect(chip.getAttribute("href")).toBe(
      "/circles/growth/conversation/post_1?video=file_9&t=61#reply-reply_1",
    );
    expect(chip.textContent).toContain("1:01");
  });

  it("treats a time on a document as a plain citation", async () => {
    render(Harness, {
      content: 'Churn fell. <AssetRef assetId="file_1" time="83" />',
      attachments: [report],
    });

    const chip = await screen.findByRole("link", { name: /report\.pdf/ });

    expect(chip.getAttribute("href")).toBe("#asset-file_1");
    expect(chip.getAttribute("title")).toBe("Open report.pdf");
    expect(chip.textContent).not.toContain("1:23");
  });
});
