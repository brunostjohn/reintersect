// @vitest-environment jsdom

import { mutators } from "@reintersect/zero";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import { PostVideoMoments } from "./postVideoMoments.svelte";
import { ThreadComposerState } from "./threadComposerState.svelte";

const { threadComposer, mutations } = vi.hoisted(() => ({
  threadComposer: { current: undefined as ThreadComposerState | undefined },
  mutations: [] as { mutator: unknown; mutate: ReturnType<typeof vi.fn> }[],
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (definition: () => { mutator: unknown }) => {
    const mutation = { mutator: definition().mutator, mutate: vi.fn(() => Promise.resolve()) };
    mutations.push(mutation);

    return mutation;
  },
}));

vi.mock("$lib/components/teams/postView/threadComposerState.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./threadComposerState.svelte")>()),
  useThreadComposerState: () => threadComposer.current,
}));

const POST_ID = "post-1";
const ROOT_REPLY_ID = "reply-1";
const MOMENT = { assetId: "file-upload-1", timeMs: 42_000, label: "Demo" };
const QUOTE = { ...MOMENT, text: "The second screen loses people." };
const CHIP = { type: "videoMoment", attrs: MOMENT };
const SPACE = { type: "text", text: " " };

const setup = () => {
  const composer = new ThreadComposerState();
  threadComposer.current = composer;
  mutations.length = 0;

  const moments = new PostVideoMoments(() => ({ id: POST_ID }));
  const inserted: unknown[][] = [];
  const unregister = moments.registerComposer((nodes) => inserted.push(nodes));
  const mutationFor = (mutator: unknown) => mutations.find((entry) => entry.mutator === mutator);

  return { composer, moments, inserted, unregister, mutationFor };
};

describe("PostVideoMoments", () => {
  beforeEach(() => {
    vi.mocked(analytics.capture).mockClear();
  });

  it("targets the post and inserts a moment chip, recording the reply start", () => {
    const { composer, moments, inserted } = setup();

    composer.open(ROOT_REPLY_ID);
    moments.actionsFor({ kind: "post" }).replyAt(MOMENT);

    expect(composer.floatingTargetId).toBeNull();
    expect(composer.floatingFocusSignal).toBe(1);
    expect(inserted).toEqual([[CHIP, SPACE]]);
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reply_started", {
      file_upload_id: MOMENT.assetId,
      post_id: POST_ID,
      target: "post_composer",
      time_ms: MOMENT.timeMs,
      source: "overlay",
    });
  });

  it("targets the thread and inserts the chip into the same composer", () => {
    const { composer, moments, inserted } = setup();
    const actions = moments.actionsFor({ kind: "thread", rootReplyId: ROOT_REPLY_ID });

    actions.replyAt(MOMENT, "transcript_reply");

    expect(actions.surface).toBe("reply");
    expect(composer.floatingTargetId).toBe(ROOT_REPLY_ID);
    expect(composer.floatingFocusSignal).toBe(1);
    expect(inserted).toEqual([[CHIP, SPACE]]);
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reply_started", {
      file_upload_id: MOMENT.assetId,
      post_id: POST_ID,
      target: "thread_composer",
      time_ms: MOMENT.timeMs,
      source: "transcript_reply",
    });
  });

  it("quotes the cue as a quote of the video moment", () => {
    const { moments, inserted } = setup();

    moments.actionsFor({ kind: "post" }).quoteAt(QUOTE);

    expect(inserted).toEqual([
      [
        {
          type: "quote",
          attrs: {
            source: { kind: "video", id: MOMENT.assetId, timeMs: MOMENT.timeMs, label: "Demo" },
            anchor: { exact: QUOTE.text, prefix: "", suffix: "", start: 0 },
          },
          content: [{ type: "paragraph", content: [{ type: "text", text: QUOTE.text }] }],
        },
        { type: "paragraph" },
      ],
    ]);
    expect(analytics.capture).toHaveBeenCalledWith(
      "video_moment_reply_started",
      expect.objectContaining({ source: "transcript_quote", target: "post_composer" }),
    );
  });

  it("stops inserting once the composer unregisters", () => {
    const { moments, inserted, unregister } = setup();

    unregister();
    moments.actionsFor({ kind: "post" }).replyAt(MOMENT);

    expect(inserted).toEqual([]);
    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("records no reply start when no composer is registered", () => {
    threadComposer.current = new ThreadComposerState();
    const moments = new PostVideoMoments(() => ({ id: POST_ID }));

    moments.actionsFor({ kind: "post" }).replyAt(MOMENT);
    moments.actionsFor({ kind: "thread", rootReplyId: ROOT_REPLY_ID }).quoteAt(QUOTE);

    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("creates a reaction through the create mutator and records the add", () => {
    const { moments, mutationFor } = setup();

    moments.react({
      fileUploadId: MOMENT.assetId,
      emoji: "❤️",
      timeMs: 42_300,
      source: "overlay_quick",
    });

    const create = mutationFor(mutators.videoMomentReaction.create);
    expect(create?.mutate).toHaveBeenCalledWith({
      id: expect.any(String),
      fileUploadId: MOMENT.assetId,
      emoji: "❤️",
      timeMs: 42_300,
      createdAt: expect.any(Number),
    });
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: MOMENT.assetId,
      emoji: "❤️",
      action: "add",
      source: "overlay_quick",
    });
  });

  it("deletes a reaction through the delete mutator and records the removal", () => {
    const { moments, mutationFor } = setup();

    moments.unreact({
      id: "reaction-1",
      fileUploadId: MOMENT.assetId,
      emoji: "custom:emoji_shipit",
      source: "overlay_picker",
    });

    expect(mutationFor(mutators.videoMomentReaction.delete)?.mutate).toHaveBeenCalledWith({
      id: "reaction-1",
    });
    expect(analytics.capture).toHaveBeenCalledWith("video_moment_reaction_selected", {
      file_upload_id: MOMENT.assetId,
      emoji: "custom:emoji_shipit",
      action: "remove",
      source: "overlay_picker",
    });
  });
});
