import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getConversationPermalink,
  getConversationShareData,
  getReplyPermalink,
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

describe("permalinks", () => {
  it("constructs the canonical conversation URL and share payload", () => {
    const options = {
      origin,
      postId: "conversation-123",
      teamSlug: "product",
    };

    expect(getConversationPermalink(options)).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123",
    );
    expect(getConversationShareData({ ...options, title: "A useful conversation" })).toEqual({
      title: "A useful conversation",
      url: "https://app.reintersect.com/circles/product/conversation/conversation-123",
    });
  });

  it("constructs the canonical parent-reply URL and safe share payload", () => {
    const options = {
      origin,
      postId: "conversation-123",
      replyId: "reply-456",
      teamSlug: "product",
    };

    expect(getReplyPermalink(options)).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456",
    );
    expect(getReplyShareData(options)).toEqual({
      title: REPLY_SHARE_TITLE,
      url: "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456",
    });
  });

  it("constructs the canonical subreply URL and safe share payload", () => {
    const options = {
      origin,
      parentReplyId: "reply-456",
      postId: "conversation-123",
      replyId: "subreply-789",
      teamSlug: "product",
    };
    const url =
      "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456-subreply-subreply-789";

    expect(getReplyPermalink(options)).toBe(url);
    expect(getReplyShareData(options)).toEqual({
      title: REPLY_SHARE_TITLE,
      url,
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
    expect(sharePermalink(data, {})).toBe(false);
    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("invokes share synchronously with the exact payload", () => {
    const share = vi.fn(() => new Promise<void>(() => {}));

    expect(sharePermalink(data, { share })).toBe(true);
    expect(share).toHaveBeenCalledWith(data);
  });

  it("silently ignores user cancellation", async () => {
    const cancellation = new DOMException("Share cancelled", "AbortError");

    sharePermalink(data, { share: vi.fn().mockRejectedValue(cancellation) });
    await Promise.resolve();

    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("captures genuine errors and directs the user to Copy link", async () => {
    const error = new Error("Native share failed");

    sharePermalink(data, { share: vi.fn().mockRejectedValue(error) });
    await Promise.resolve();

    expect(mocks.captureException).toHaveBeenCalledWith(error);
    expect(mocks.toastError).toHaveBeenCalledWith("Couldn't share this link", {
      description: "Use Copy link instead.",
    });
  });
});
