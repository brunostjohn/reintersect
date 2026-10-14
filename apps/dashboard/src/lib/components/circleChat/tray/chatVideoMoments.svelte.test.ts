import type { JSONContent } from "@tiptap/core";
import { setVideoMomentActions } from "@reintersect/tiptap-svelte";
import { mutators } from "@reintersect/zero";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import { provideChatVideoMoments } from "./chatVideoMoments.svelte";

const { mutations } = vi.hoisted(() => ({
  mutations: [] as { mutator: unknown; mutate: ReturnType<typeof vi.fn> }[],
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("@reintersect/tiptap-svelte", () => ({ setVideoMomentActions: vi.fn() }));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (definition: () => { mutator: unknown }) => {
    const mutation = { mutator: definition().mutator, mutate: vi.fn(() => Promise.resolve()) };
    mutations.push(mutation);

    return mutation;
  },
}));

const MOMENT = { assetId: "upload-demo", timeMs: 42_000, label: "Demo cut" };
const QUOTE = { ...MOMENT, text: "Here the decision gets written down for us." };

const setup = (bound = true) => {
  mutations.length = 0;
  vi.mocked(setVideoMomentActions).mockClear();

  const replies: ReadonlyArray<JSONContent>[] = [];
  const reply = (content: ReadonlyArray<JSONContent>) => {
    replies.push(content);
  };

  provideChatVideoMoments({
    reply: () => (bound ? reply : undefined),
    reactionPicker: (() => undefined) as never,
  });

  const actions = vi.mocked(setVideoMomentActions).mock.lastCall?.[0];
  if (actions === undefined) throw new Error("chat video moments were not provided");

  const mutationFor = (mutator: unknown) => mutations.find((entry) => entry.mutator === mutator);

  return { actions, replies, mutationFor };
};

describe("provideChatVideoMoments", () => {
  beforeEach(() => {
    vi.mocked(analytics.capture).mockClear();
  });

  it("replies to the message with a moment chip followed by a space", () => {
    const { actions, replies } = setup();

    actions.replyAt(MOMENT, "overlay");

    expect(actions.surface).toBe("reply");
    expect(replies).toEqual([
      [
        { type: "videoMoment", attrs: MOMENT },
        { type: "text", text: " " },
      ],
    ]);
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reply_started", {
      file_upload_id: MOMENT.assetId,
      target: "chat_composer",
      time_ms: MOMENT.timeMs,
      source: "overlay",
    });
  });

  it("quotes a transcript line as a video quote and leaves a paragraph to type into", () => {
    const { actions, replies } = setup();

    actions.quoteAt(QUOTE);

    const [[quote, paragraph]] = replies;

    expect(quote).toMatchObject({
      type: "quote",
      attrs: { source: { kind: "video", id: MOMENT.assetId, timeMs: MOMENT.timeMs } },
    });
    expect(paragraph).toStrictEqual({ type: "paragraph" });
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reply_started", {
      file_upload_id: MOMENT.assetId,
      target: "chat_composer",
      time_ms: MOMENT.timeMs,
      source: "transcript_quote",
    });
  });

  it("does nothing when the row has nowhere to reply", () => {
    const { actions, replies } = setup(false);

    actions.replyAt(MOMENT);
    actions.quoteAt(QUOTE);

    expect(replies).toStrictEqual([]);
    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("adds and removes moment reactions through the shared mutators", () => {
    const { actions, mutationFor } = setup();

    actions.react({
      fileUploadId: MOMENT.assetId,
      emoji: "🔥",
      timeMs: 4000,
      source: "overlay_quick",
    });
    actions.unreact({
      id: "reaction-1",
      fileUploadId: MOMENT.assetId,
      emoji: "🔥",
      source: "marker_panel",
    });

    expect(mutationFor(mutators.videoMomentReaction.create)?.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ fileUploadId: MOMENT.assetId, emoji: "🔥", timeMs: 4000 }),
    );
    expect(mutationFor(mutators.videoMomentReaction.delete)?.mutate).toHaveBeenCalledWith({
      id: "reaction-1",
    });
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: MOMENT.assetId,
      emoji: "🔥",
      action: "add",
      source: "overlay_quick",
    });
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: MOMENT.assetId,
      emoji: "🔥",
      action: "remove",
      source: "marker_panel",
    });
  });
});
