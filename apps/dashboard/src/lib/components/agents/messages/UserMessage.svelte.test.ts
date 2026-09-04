import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ComponentProps } from "svelte";
import type { ConversationMessageMeta } from "$lib/components/agents/model";
import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UserMessageTestHost from "$lib/components/agents/messages/UserMessageTestHost.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: "authContext",
  useAuthContext: () => ({ memberId: "member-1" }),
}));

vi.mock("$lib/components/zero", () => ({
  ROW_INTERACTIVE_EXIT_OVERSCAN: "0px",
  useRowUpgrades: () => undefined,
  useRowVisibility: () => undefined,
  useZero: () => ({ mutate: vi.fn() }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      addMessageReaction: (args: unknown) => ({ mutator: "ai.addMessageReaction", args }),
      removeMessageReaction: (args: unknown) => ({ mutator: "ai.removeMessageReaction", args }),
    },
  },
}));

const BUBBLE_TEXT = "Look at this report";

const promptMessage = (paragraphs: readonly string[]) =>
  ({
    id: "user-1",
    role: "user",
    parts: [
      {
        type: "data-userContent",
        data: {
          type: "doc",
          content: paragraphs.map((text) => ({
            type: "paragraph",
            content: [{ type: "text", text }],
          })),
        },
      },
    ],
  }) as unknown as AgentUIMessage;

const author = {
  memberId: "member-2",
  firstName: "Ada",
  lastName: "Lovelace",
  image: null,
};

const attachment = {
  id: "attachment-1",
  position: 0,
  fileUpload: {
    id: "file_1",
    fileName: "report.pdf",
    mimeType: "application/pdf",
    fileSize: 2048,
  },
};

const core = {
  tail: { lastUserMessageId: "user-1" },
  turnSettled: true,
  latestTurnCompacted: false,
  hasMultipleParticipants: true,
  selfAuthor: undefined,
  turnRewrite: { resendEditedMessage: vi.fn() },
  composerSend: { pendingMessage: () => undefined },
  conversationId: "convo-1",
  reactionsEnabled: true,
};

interface RenderMessageOptions {
  paragraphs?: readonly string[];
  attachments?: readonly (typeof attachment)[];
}

const renderMessage = ({ paragraphs = [], attachments = [] }: RenderMessageOptions) =>
  render(UserMessageTestHost, {
    props: {
      core,
      message: promptMessage(paragraphs),
      meta: {
        createdAt: 0,
        eventId: "event-1",
        sortPath: "event-1",
        author,
        attachments,
      } as unknown as ConversationMessageMeta,
    } as unknown as ComponentProps<typeof UserMessageTestHost>,
  });

beforeEach(() => {
  cleanup();
});

describe("UserMessage attachment-only rows", () => {
  it("names the author of an attachment-only message", () => {
    renderMessage({ attachments: [attachment] });

    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download report.pdf" })).toBeTruthy();
  });

  it("renders exactly one avatar beside the attachments", () => {
    const { container } = renderMessage({ attachments: [attachment] });

    expect(container.querySelectorAll("[data-avatar-root]")).toHaveLength(1);
  });

  it("offers add-reaction on an attachment-only message", () => {
    renderMessage({ attachments: [attachment] });

    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });

  it("keeps the bubble and the attachments in one authored row", () => {
    const { container } = renderMessage({
      paragraphs: [BUBBLE_TEXT],
      attachments: [attachment],
    });

    expect(screen.getByText(BUBBLE_TEXT)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download report.pdf" })).toBeTruthy();
    expect(container.querySelectorAll("[data-avatar-root]")).toHaveLength(1);
  });

  it("shows nothing but the actions when there is no bubble and no attachment", () => {
    const { container } = renderMessage({});

    expect(screen.queryByText("Ada Lovelace")).toBeNull();
    expect(container.querySelector("[data-avatar-root]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download report.pdf" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });
});
