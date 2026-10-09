import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DeleteConversationDialogTestHost from "./DeleteConversationDialogTestHost.svelte";

interface CapturedOptions {
  errorMessage?: string;
  settlement?: string;
  mutator: (args: { id: string }) => unknown;
  onSuccess?: (args: { id: string }, context: undefined) => unknown;
}

const captured = vi.hoisted(() => ({ options: undefined as (() => CapturedOptions) | undefined }));
const clientAccepted = vi.hoisted(() => vi.fn());

vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZeroMutation: (options: () => CapturedOptions) => {
    captured.options = options;

    return {
      isPending: false,
      isPendingFor: () => false,
      mutate: clientAccepted,
    };
  },
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: { deleteConversation: (args: { id: string }) => ({ deleteConversation: args }) },
  },
}));

const mutationOptions = () => {
  if (captured.options === undefined) throw new Error("The dialog declared no mutation");

  return captured.options();
};

beforeEach(() => {
  captured.options = undefined;
  clientAccepted.mockClear();
});

afterEach(cleanup);

describe("DeleteConversationDialog", () => {
  it("settles on the client promise rather than waiting for the server", () => {
    render(DeleteConversationDialogTestHost, {
      conversationId: "conversation-1",
      onOpenChange: vi.fn(),
    });

    expect(mutationOptions().settlement).toBeUndefined();
  });

  it("carries the message that opts the failure into a production toast", () => {
    render(DeleteConversationDialogTestHost, {
      conversationId: "conversation-1",
      onOpenChange: vi.fn(),
    });

    expect(mutationOptions().errorMessage).toBe("Failed to delete conversation");
  });

  it("deletes the conversation it was given", async () => {
    render(DeleteConversationDialogTestHost, {
      conversationId: "conversation-1",
      onOpenChange: vi.fn(),
    });

    await fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(clientAccepted).toHaveBeenCalledWith({ id: "conversation-1" });
  });

  it("closes and reports the deletion as soon as the client accepts", async () => {
    const onOpenChange = vi.fn();
    const onDeleted = vi.fn();
    render(DeleteConversationDialogTestHost, {
      conversationId: "conversation-1",
      onDeleted,
      onOpenChange,
    });

    await mutationOptions().onSuccess?.({ id: "conversation-1" }, undefined);

    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onDeleted).toHaveBeenCalledOnce();
  });
});
