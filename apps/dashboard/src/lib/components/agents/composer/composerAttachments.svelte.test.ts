import type { AgentAttachment } from "$lib/effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { pendingAttachmentPreviews } from "$lib/components/agents/model";
import { createComposerAttachments } from "./composerAttachments.svelte";

const mocks = vi.hoisted(() => ({
  apiEffect: vi.fn<(effect: unknown) => Promise<unknown>>(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  pending: new Map<string, unknown>(),
  probeVideoFile: vi.fn(),
}));

vi.mock("@reintersect/ui/video-player", () => ({ probeVideoFile: mocks.probeVideoFile }));

vi.mock("./composerAttachmentUpload", () => ({
  apiEffect: (effect: unknown) => mocks.apiEffect(effect),
  mediaCategory: () => "image",
  putFile: () => Promise.resolve("etag"),
  uploadFailureCategory: () => "unknown",
}));

vi.mock("$lib/effect", () => ({ AgentAttachmentClient: { key: "AgentAttachmentClient" } }));
vi.mock("$lib/components/agents/hooks/pendingSendContext.svelte", () => ({
  usePendingSendContext: () => mocks.pending,
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError, info: mocks.toastInfo } }));

const restored = (id: string, userMessageId: string): AgentAttachment => ({
  id,
  userMessageId,
  fileName: `${id}.png`,
  mimeType: "image/png",
  fileSize: 128,
  source: "picker",
  status: "uploaded",
});

interface Harness {
  readonly attachments: ReturnType<typeof createComposerAttachments>;
  readonly setConversationId: (id: string) => void;
  readonly dispose: () => void;
}

const mount = (initialConversationId = "conversation-one"): Harness => {
  const state = $state({ conversationId: initialConversationId });
  const created: { store?: ReturnType<typeof createComposerAttachments> } = {};

  const dispose = $effect.root(() => {
    created.store = createComposerAttachments(() => state.conversationId);
    flushSync();
  });

  const attachments = created.store;

  if (attachments === undefined) throw new Error("composer attachments were not created");

  return {
    attachments,
    setConversationId: (id: string) => {
      state.conversationId = id;
      flushSync();
    },
    dispose,
  };
};

const settleRestore = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending.clear();
  mocks.apiEffect.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const stubObjectUrls = () => {
  const createObjectURL = vi.fn(() => "blob:poster");
  const revokeObjectURL = vi.fn();

  vi.stubGlobal(
    "URL",
    Object.assign(class StubbedUrl extends URL {}, { createObjectURL, revokeObjectURL }),
  );

  return { createObjectURL, revokeObjectURL };
};

const settleProbe = async () => {
  await vi.waitFor(() => expect(mocks.probeVideoFile).toHaveBeenCalled());
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

test("stores the probed poster frame and duration on a video and revokes them on removal", async () => {
  const urls = stubObjectUrls();
  mocks.probeVideoFile.mockResolvedValue({
    durationMs: 42_000,
    aspectRatio: "16:9",
    posterBlob: new Blob(["frame"], { type: "image/jpeg" }),
  });
  const { attachments, dispose } = mount();
  await settleRestore();

  attachments.add([new File(["clip"], "clip.mp4", { type: "video/mp4" })], "picker");
  await settleProbe();

  const [video] = attachments.items;
  expect(video).toMatchObject({ posterUrl: "blob:poster", durationMs: 42_000 });
  expect(video?.previewUrl).toBeUndefined();

  await attachments.remove(video?.localId ?? "");

  expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:poster");
  dispose();
});

test("keeps a video without a poster when the probe finds no frame", async () => {
  const urls = stubObjectUrls();
  mocks.probeVideoFile.mockResolvedValue({ durationMs: null, aspectRatio: null, posterBlob: null });
  const { attachments, dispose } = mount();
  await settleRestore();

  attachments.add([new File(["clip"], "clip.mov", { type: "video/quicktime" })], "picker");
  await settleProbe();

  expect(attachments.items[0]).toMatchObject({ posterUrl: undefined, durationMs: undefined });
  expect(urls.createObjectURL).not.toHaveBeenCalled();
  dispose();
});

test("does not probe files that are not videos", async () => {
  stubObjectUrls();
  const { attachments, dispose } = mount();
  await settleRestore();

  attachments.add([new File(["notes"], "notes.md", { type: "text/markdown" })], "picker");
  flushSync();

  expect(mocks.probeVideoFile).not.toHaveBeenCalled();
  dispose();
});

test("take revokes poster frames instead of handing them to the sent message", async () => {
  const urls = stubObjectUrls();
  mocks.probeVideoFile.mockResolvedValue({
    durationMs: 3000,
    aspectRatio: "9:16",
    posterBlob: new Blob(["frame"], { type: "image/jpeg" }),
  });
  const { attachments, dispose } = mount();
  await settleRestore();

  attachments.add([new File(["clip"], "clip.mp4", { type: "video/mp4" })], "picker");
  await settleProbe();

  const draft = attachments.take();

  expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:poster");
  expect(draft.items[0]?.posterUrl).toBeUndefined();
  pendingAttachmentPreviews.drop(draft.userMessageId);
  dispose();
});

test("take clears the rail, rotates the message id, and hands previews to the registry", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, dispose } = mount();
  await settleRestore();

  expect(attachments.items).toHaveLength(1);
  expect(attachments.isReady).toBe(true);

  const draft = attachments.take();

  expect(draft.userMessageId).toBe("message-one");
  expect(draft.conversationId).toBe("conversation-one");
  expect(attachments.items).toStrictEqual([]);
  expect(attachments.userMessageId).not.toBe("message-one");
  expect(
    pendingAttachmentPreviews.read("message-one").map(({ fileUploadId }) => fileUploadId),
  ).toStrictEqual(["file-one"]);

  pendingAttachmentPreviews.drop("message-one");
  dispose();
});

test("does not restore uploads owned by a send after the conversation remounts", async () => {
  mocks.pending.set("message-one", {});
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);
  const { attachments, dispose } = mount();
  await settleRestore();

  expect(attachments.items).toStrictEqual([]);
  dispose();
});

test("putBack restores the draft into an empty rail and reclaims its previews", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, dispose } = mount();
  await settleRestore();

  const draft = attachments.take();
  attachments.putBack(draft);

  expect(attachments.userMessageId).toBe("message-one");
  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-one"]);
  expect(attachments.items[0]?.status).toBe("uploaded");
  expect(pendingAttachmentPreviews.read("message-one")).toStrictEqual([]);
  expect(mocks.toastError).not.toHaveBeenCalled();

  dispose();
});

test("putBack cancels the draft and warns when the rail already holds new attachments", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, setConversationId, dispose } = mount();
  await settleRestore();

  const draft = attachments.take();

  mocks.apiEffect.mockResolvedValueOnce([restored("file-two", "message-two")]);
  setConversationId("conversation-two");
  await settleRestore();

  mocks.apiEffect.mockClear();
  attachments.putBack(draft);

  expect(attachments.userMessageId).toBe("message-two");
  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-two"]);
  expect(mocks.apiEffect).toHaveBeenCalledOnce();
  expect(mocks.toastError).toHaveBeenCalledOnce();
  expect(pendingAttachmentPreviews.read("message-one")).toStrictEqual([]);

  dispose();
});

test("discards a restore that resolves after the conversation changed", async () => {
  const slow = Promise.resolve([restored("stale", "message-stale")]);

  mocks.apiEffect.mockReturnValueOnce(new Promise((resolve) => setTimeout(() => resolve(slow), 0)));

  const { attachments, setConversationId, dispose } = mount();

  mocks.apiEffect.mockResolvedValueOnce([restored("fresh", "message-fresh")]);
  setConversationId("conversation-two");

  await new Promise((resolve) => setTimeout(resolve, 5));
  flushSync();

  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["fresh"]);
  expect(attachments.userMessageId).toBe("message-fresh");

  dispose();
});

test("detaches the old conversation's uploaded files before a stalled restore", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);
  const { attachments, setConversationId, dispose } = mount();
  await settleRestore();
  const next = Promise.withResolvers<AgentAttachment[]>();
  mocks.apiEffect.mockReturnValueOnce(next.promise);

  setConversationId("conversation-two");

  expect(attachments.items).toStrictEqual([]);
  expect(attachments.hasAttachments).toBe(false);
  expect(attachments.userMessageId).not.toBe("message-one");
  next.resolve([restored("file-two", "message-two")]);
  await settleRestore();
  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-two"]);
  expect(attachments.items[0]?.conversationId).toBe("conversation-two");
  dispose();
});

test("ignores a restore that resolves after its composer is disposed", async () => {
  const restoredFiles = Promise.withResolvers<AgentAttachment[]>();
  mocks.apiEffect.mockReturnValueOnce(restoredFiles.promise);
  const { attachments, dispose } = mount();

  dispose();
  restoredFiles.resolve([restored("file-one", "message-one")]);
  await settleRestore();
  expect(attachments.items).toStrictEqual([]);
});

test("retry removes a restored item that no longer has its file", async () => {
  mocks.apiEffect.mockResolvedValueOnce([
    { ...restored("half", "message-one"), status: "pending" as const },
  ]);

  const { attachments, dispose } = mount();
  await settleRestore();

  expect(attachments.isReady).toBe(false);

  attachments.retry("half");
  await settleRestore();

  expect(attachments.items).toStrictEqual([]);
  expect(attachments.isReady).toBe(true);
  expect(mocks.toastError).toHaveBeenCalledOnce();

  dispose();
});

test("remove cancels the reservation exactly once for an uploaded item", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, dispose } = mount();
  await settleRestore();

  mocks.apiEffect.mockClear();
  await attachments.remove("file-one");

  expect(attachments.items).toStrictEqual([]);
  expect(mocks.apiEffect).toHaveBeenCalledOnce();

  dispose();
});

test("does not refill the rail when the send's own files come back from restore", async () => {
  mocks.apiEffect.mockResolvedValueOnce([
    restored("file-one", "message-one"),
    restored("file-two", "message-one"),
    restored("file-three", "message-one"),
  ]);

  const { attachments, setConversationId, dispose } = mount("draft-conversation");
  await settleRestore();

  expect(attachments.items).toHaveLength(3);

  const draft = attachments.take();

  expect(attachments.items).toStrictEqual([]);

  mocks.apiEffect.mockResolvedValueOnce([
    restored("file-one", "message-one"),
    restored("file-two", "message-one"),
    restored("file-three", "message-one"),
  ]);
  setConversationId("conversation-one");
  await settleRestore();

  expect(attachments.items).toStrictEqual([]);
  expect(attachments.userMessageId).not.toBe("message-one");

  pendingAttachmentPreviews.drop(draft.userMessageId);
  dispose();
});

test("adopts a restored group again once its draft was put back", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, setConversationId, dispose } = mount("draft-conversation");
  await settleRestore();

  attachments.putBack(attachments.take());

  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-one"]);

  await attachments.remove("file-one");

  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);
  setConversationId("conversation-one");
  await settleRestore();

  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-one"]);

  dispose();
});

test("switching conversation under an in-flight draft clears the rail it left behind", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, setConversationId, dispose } = mount();
  await settleRestore();

  const draft = attachments.take();

  mocks.apiEffect.mockResolvedValueOnce([restored("file-two", "message-two")]);
  setConversationId("conversation-two");
  await settleRestore();

  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-two"]);
  expect(mocks.toastInfo).not.toHaveBeenCalled();

  mocks.apiEffect.mockResolvedValueOnce([]);
  setConversationId("conversation-three");
  await settleRestore();

  expect(attachments.items).toStrictEqual([]);
  expect(mocks.toastInfo).toHaveBeenCalledOnce();
  expect(mocks.toastError).not.toHaveBeenCalled();

  pendingAttachmentPreviews.drop(draft.userMessageId);
  dispose();
});

test("release frees the draft id so its conversation adopts the group again", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, setConversationId, dispose } = mount("draft-conversation");
  await settleRestore();

  const draft = attachments.take();

  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);
  setConversationId("conversation-one");
  await settleRestore();

  expect(attachments.items).toStrictEqual([]);

  attachments.release(draft);

  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);
  setConversationId("draft-conversation");
  await settleRestore();

  expect(attachments.items.map(({ id }) => id)).toStrictEqual(["file-one"]);
  expect(attachments.userMessageId).toBe("message-one");

  dispose();
});

test("release leaves the attachments of the conversation they were sent in alone", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, dispose } = mount();
  await settleRestore();

  const draft = attachments.take();

  mocks.apiEffect.mockClear();
  attachments.release(draft);
  await settleRestore();

  expect(mocks.apiEffect).not.toHaveBeenCalled();
  expect(mocks.toastError).not.toHaveBeenCalled();
  expect(pendingAttachmentPreviews.read(draft.userMessageId)).toStrictEqual([]);

  dispose();
});
