import type { ComponentProps } from "svelte";
import type { MessageFeedbackApi } from "$lib/components/agents/hooks";
import type MessageFeedbackActions from "$lib/components/agents/messages/MessageFeedbackActions.svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MessageFeedbackActionsTestHost from "./MessageFeedbackActionsTestHost.svelte";

const mocks = vi.hoisted(() => ({ isPhone: false }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({
    get current() {
      return mocks.isPhone;
    },
  }),
}));

const api = {
  clear: vi.fn<MessageFeedbackApi["clear"]>(() => Promise.resolve()),
  set: vi.fn<MessageFeedbackApi["set"]>(() => Promise.resolve()),
};

type FeedbackProps = ComponentProps<typeof MessageFeedbackActions>;

const renderFeedback = (props: Partial<FeedbackProps> = {}) =>
  render(MessageFeedbackActionsTestHost, {
    props: { assistantMessageId: "assistant-1", api, interactive: true, ...props },
  });

const dislike = () => fireEvent.click(screen.getByRole("button", { name: "Dislike" }));

const typeReason = async (value: string) =>
  fireEvent.input(await screen.findByLabelText("Feedback reason"), { target: { value } });

const DISMISS_LAYER_ARM_MS = 20;

const armDismissLayer = () => new Promise((resolve) => setTimeout(resolve, DISMISS_LAYER_ARM_MS));

beforeEach(() => {
  cleanup();
  mocks.isPhone = false;
  api.clear.mockClear();
  api.set.mockClear();
});

describe("MessageFeedbackActions vote timing", () => {
  it("sends nothing until the panel closes, then sends the vote once", async () => {
    renderFeedback();

    await dislike();

    expect(await screen.findByLabelText("Feedback reason")).toBeTruthy();
    expect(api.set).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Dislike" }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    await typeReason("  It missed the deploy step.  ");
    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith({
      id: expect.any(String),
      assistantMessageId: "assistant-1",
      rating: "Down",
      reason: "It missed the deploy step.",
    });
    expect(api.clear).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByLabelText("Feedback reason")).toBeNull());
  });

  it("records the vote with no reason when the panel is dismissed by clicking outside", async () => {
    renderFeedback();

    await dislike();
    await armDismissLayer();
    await fireEvent.pointerDown(document.body, { clientX: 400, clientY: 400 });

    await vi.waitFor(() => {
      expect(api.set).toHaveBeenCalledTimes(1);
    });

    expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ rating: "Down", reason: null }));
    expect(screen.queryByLabelText("Feedback reason")).toBeNull();
  });

  it("records the vote when the panel is dismissed with Escape", async () => {
    renderFeedback();

    await dislike();
    await typeReason("Wrong tone");
    await fireEvent.keyDown(document, { key: "Escape" });

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "Down", reason: "Wrong tone" }),
    );
  });

  it("records the vote when the thumb itself closes the panel", async () => {
    renderFeedback();

    await dislike();
    await dislike();

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ rating: "Down", reason: null }));
    expect(api.clear).not.toHaveBeenCalled();
  });

  it("sends no reason when only whitespace was typed", async () => {
    renderFeedback();

    await dislike();
    await typeReason("   ");
    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ reason: null }));
  });

  it("flushes the open panel exactly once when the message unmounts", async () => {
    const { unmount } = renderFeedback();

    await dislike();
    await typeReason("Never closed it");

    expect(api.set).not.toHaveBeenCalled();

    unmount();

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "Down", reason: "Never closed it" }),
    );
  });

  it("does not send again on unmount once the panel has already closed", async () => {
    const { unmount } = renderFeedback();

    await dislike();
    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(api.set).toHaveBeenCalledTimes(1);

    unmount();

    expect(api.set).toHaveBeenCalledTimes(1);
  });
});

describe("MessageFeedbackActions reopened vote", () => {
  const recorded = { id: "feedback-1", rating: "Down", reason: "Earlier note" } as const;

  it("shows the recorded reason and sends nothing when it is left untouched", async () => {
    const { rerender } = renderFeedback({ feedback: recorded });

    await rerender({ open: true });

    const textarea = await screen.findByLabelText<HTMLTextAreaElement>("Feedback reason");
    expect(textarea.value).toBe("Earlier note");

    await rerender({ open: false });

    expect(api.set).not.toHaveBeenCalled();
    expect(api.clear).not.toHaveBeenCalled();
  });

  it("sends once when the reopened reason is edited", async () => {
    const { rerender } = renderFeedback({ feedback: recorded });

    await rerender({ open: true });
    await typeReason("A sharper note");
    await rerender({ open: false });

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(
      expect.objectContaining({ id: "feedback-1", rating: "Down", reason: "A sharper note" }),
    );
  });
});

describe("MessageFeedbackActions other votes", () => {
  it("records a like in one call and abandons an open dislike draft", async () => {
    renderFeedback();

    await dislike();
    await typeReason("Never mind");
    await fireEvent.click(screen.getByRole("button", { name: "Like" }));

    expect(api.set).toHaveBeenCalledTimes(1);
    expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ rating: "Up", reason: null }));
  });

  it("clears a recorded dislike in one call", async () => {
    renderFeedback({ feedback: { id: "feedback-1", rating: "Down", reason: null } });

    await dislike();

    expect(api.clear).toHaveBeenCalledTimes(1);
    expect(api.clear).toHaveBeenCalledWith("feedback-1");
    expect(api.set).not.toHaveBeenCalled();
  });

  it("asks for the reason in a drawer on a phone", async () => {
    mocks.isPhone = true;

    renderFeedback();

    await dislike();

    expect(await screen.findByLabelText("Feedback reason")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Feedback on this answer" })).toBeTruthy();
    expect(api.set).not.toHaveBeenCalled();
  });
});
