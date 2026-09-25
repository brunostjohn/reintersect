import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getConversationShareData,
  getReplyShareData,
  REPLY_SHARE_TITLE,
  sharePermalink,
  supportsNativeShare,
} from "$lib/sharing";

const mocks = vi.hoisted(() => ({
  captureException: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@sentry/sveltekit", () => ({
  captureException: mocks.captureException,
}));

vi.mock("svelte-sonner", () => ({
  toast: { error: mocks.toastError },
}));

const origin = "https://app.reintersect.com";

afterEach(() => {
  vi.clearAllMocks();
});

describe("share payloads", () => {
  it("titles the conversation payload with the conversation permalink", () => {
    const options = {
      origin,
      postId: "conversation-123",
      teamSlug: "product",
    };

    expect(getConversationShareData({ ...options, title: "A useful conversation" })).toEqual({
      title: "A useful conversation",
      url: "https://app.reintersect.com/circles/product/conversation/conversation-123",
    });
  });

  it("hides the reply body behind a safe title", () => {
    const options = {
      origin,
      postId: "conversation-123",
      replyId: "reply-456",
      teamSlug: "product",
    };

    expect(getReplyShareData(options)).toEqual({
      title: REPLY_SHARE_TITLE,
      url: "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456",
    });
  });

  it("carries the subreply hash into the share payload", () => {
    const options = {
      origin,
      parentReplyId: "reply-456",
      postId: "conversation-123",
      replyId: "subreply-789",
      teamSlug: "product",
    };

    expect(getReplyShareData(options)).toEqual({
      title: REPLY_SHARE_TITLE,
      url: "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456-subreply-subreply-789",
    });
  });
});

describe("native sharing", () => {
  const data = {
    title: "A useful conversation",
    url: "https://app.reintersect.com/circles/product/conversation/conversation-123",
  };

  it("reports unsupported targets without attempting to share", () => {
    expect(supportsNativeShare({})).toBe(false);
    expect(sharePermalink(data, { target: {} })).toBe(false);
    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("invokes share synchronously with the exact payload", () => {
    const share = vi.fn(() => new Promise<void>(() => {}));

    expect(sharePermalink(data, { target: { share } })).toBe(true);
    expect(share).toHaveBeenCalledWith(data);
  });

  it("reports a completed share", async () => {
    const onShared = vi.fn();

    sharePermalink(data, { target: { share: vi.fn().mockResolvedValue(undefined) }, onShared });
    await Promise.resolve();

    expect(onShared).toHaveBeenCalledOnce();
  });

  it("silently ignores user cancellation", async () => {
    const onShared = vi.fn();
    const cancellation = new DOMException("Share cancelled", "AbortError");

    sharePermalink(data, { target: { share: vi.fn().mockRejectedValue(cancellation) }, onShared });
    await Promise.resolve();

    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(onShared).not.toHaveBeenCalled();
  });

  it("captures genuine errors and directs the user to Copy link", async () => {
    const onShared = vi.fn();
    const error = new Error("Native share failed");

    sharePermalink(data, { target: { share: vi.fn().mockRejectedValue(error) }, onShared });
    await Promise.resolve();

    expect(mocks.captureException).toHaveBeenCalledWith(error);
    expect(mocks.toastError).toHaveBeenCalledWith("Couldn't share this link", {
      description: "Use Copy link instead.",
    });
    expect(onShared).not.toHaveBeenCalled();
  });
});
