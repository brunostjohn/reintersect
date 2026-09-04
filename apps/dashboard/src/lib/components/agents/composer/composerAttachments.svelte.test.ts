import type { AgentAttachment } from "$lib/effect";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { pendingAttachmentPreviews } from "$lib/components/agents/model";
import { createComposerAttachments } from "./composerAttachments.svelte";

const mocks = vi.hoisted(() => ({
  apiEffect: vi.fn<(effect: unknown) => Promise<unknown>>(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("./composerAttachmentUpload", () => ({
  apiEffect: (effect: unknown) => mocks.apiEffect(effect),
  mediaCategory: () => "image",
  putFile: () => Promise.resolve("etag"),
  uploadFailureCategory: () => "unknown",
}));

vi.mock("$lib/effect", () => ({ AgentAttachmentClient: { key: "AgentAttachmentClient" } }));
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
  mocks.apiEffect.mockResolvedValue([]);
});

test("take clears the rail, rotates the message id, and hands previews to the registry", async () => {
  mocks.apiEffect.mockResolvedValueOnce([restored("file-one", "message-one")]);

  const { attachments, dispose } = mount();
  await settleRestore();

  expect(attachments.items).toHaveLength(1);
  expect(attachments.isReady).toBe(true);

  const draft = attachments.take();

  expect(draft.userMessageId).toBe("message-one");
  expect(attachments.items).toStrictEqual([]);
  expect(attachments.userMessageId).not.toBe("message-one");
  expect(
    pendingAttachmentPreviews.read("message-one").map(({ fileUploadId }) => fileUploadId),
  ).toStrictEqual(["file-one"]);

  pendingAttachmentPreviews.drop("message-one");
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
