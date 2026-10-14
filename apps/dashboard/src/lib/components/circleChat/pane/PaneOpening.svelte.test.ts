import type { PaneOpening as PaneOpeningRow } from "./paneRows";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaneOpening from "./PaneOpening.test.svelte";

const mocks = vi.hoisted(() => ({
  post: undefined as { id: string; reactions: ReadonlyArray<object> } | undefined,
  reactionLists: 0,
  pickers: 0,
}));

vi.mock("@reintersect/zero", () => ({ queries: { posts: { thisPost: () => undefined } } }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    stale: false,
    get current() {
      return mocks.post;
    },
  }),
}));
vi.mock("@reintersect/tiptap-svelte", () => ({
  MaybeStaticContent: () => undefined,
  READ_ONLY_RICH_TEXT_CONFIG: {},
  referenceContextsByKey: () => new Map(),
  setReferenceHost: () => undefined,
  useReferenceHost: () => () => undefined,
}));
vi.mock("@reintersect/tiptap-svelte/imageColumns", () => ({ REPLY_IMAGE_COLUMN: {} }));
vi.mock("@reintersect/ui", () => ({ Timestamp: () => undefined }));
vi.mock("$lib/components/identity", () => ({
  ActorAvatar: () => undefined,
  ActorChip: () => undefined,
}));
vi.mock("$lib/components/reactions/PostReactionList.svelte", () => ({
  default: () => {
    mocks.reactionLists += 1;
  },
}));
vi.mock("$lib/components/teams/postView/PostReactionPickerButton.svelte", () => ({
  default: () => {
    mocks.pickers += 1;
  },
}));

const OPENING = {
  postId: "post-1",
  author: { name: "Ada Lovelace", identity: {} },
  createdAt: 0,
  content: { type: "doc", content: [] },
  memoKey: "post-1",
} as unknown as PaneOpeningRow;

beforeEach(() => {
  mocks.post = { id: "post-1", reactions: [] };
  mocks.reactionLists = 0;
  mocks.pickers = 0;
});

afterEach(cleanup);

describe("PaneOpening", () => {
  it("offers the reaction picker in a circle the viewer can write in", () => {
    render(PaneOpening, { opening: OPENING, writable: true });

    expect(mocks.reactionLists).toBe(1);
    expect(mocks.pickers).toBe(1);
  });

  it("reads the circle's writability from the surrounding surface", () => {
    render(PaneOpening, { opening: OPENING, writable: false });

    expect(mocks.reactionLists).toBe(0);
    expect(mocks.pickers).toBe(0);
  });

  it("keeps existing reactions visible but hides the picker in a read-only circle", () => {
    mocks.post = { id: "post-1", reactions: [{ id: "reaction-1" }] };

    render(PaneOpening, { opening: OPENING, writable: false });

    expect(mocks.reactionLists).toBe(1);
    expect(mocks.pickers).toBe(0);
  });
});
