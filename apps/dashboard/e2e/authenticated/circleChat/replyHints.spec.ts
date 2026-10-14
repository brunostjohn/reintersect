import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  chatStream,
  openCircleChat,
  openConversationPane,
  streamMessageById,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { chatHint, createReplyHint } from "$e2e/fixtures/circleChatSources";
import { circleChatShell } from "$e2e/fixtures/circleSurface";

const HINT_LABEL = "Reintersect might know";

const LONG_ANSWER = [
  "The annual plan discount was settled at fifteen percent after the pricing review,",
  "with the founders' plan kept for the first hundred workspaces and the monthly price",
  "held where it is until the next quarter, because the churn numbers from the last",
  "change were still being read and nobody wanted two moves in one quarter. Sales asked",
  "for a written note on the exceptions, and the note lives with the pricing decision.",
].join(" ");

interface HintCitationsOptions {
  sourceLabel: string;
  decisionTitle: string;
  decisionPermalink: string;
}

const hintCitations = ({
  sourceLabel,
  decisionTitle,
  decisionPermalink,
}: HintCitationsOptions): PostReplyHintCitation[] => [
  {
    kind: "memory",
    memoryId: `memory_${shortId()}`,
    memoryKind: "decision",
    text: "Annual plans are fifteen percent off",
    recordedOn: Date.now(),
    sourceLabel,
    permalink: null,
  },
  {
    kind: "decision",
    decisionId: `decision_${shortId()}`,
    postId: `post_${shortId()}`,
    teamSlug: "pricing",
    title: decisionTitle,
    permalink: decisionPermalink,
  },
];

test.describe("Hints under chat messages", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("a hint shows under its message with its sources, expands, and stays dismissed", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const sourceLabel = `Pricing call notes ${shortId()}`;
    const decisionTitle = `Annual plan discount ${shortId()}`;
    const decisionPermalink = `${chatCircle.url}?c=decision-${shortId()}`;
    const [message] = await createChatMessages({
      circle: chatCircle,
      messages: [
        {
          authorMemberId: workspaceActors.user.memberId,
          text: `What did we land on for annual pricing ${shortId()}`,
        },
      ],
    });

    if (message === undefined) throw new Error("Expected the seeded chat message");

    await createReplyHint({
      answer: LONG_ANSWER,
      citations: hintCitations({ sourceLabel, decisionTitle, decisionPermalink }),
      messageId: message.id,
      organizationId: workspaceActors.workspace.id,
    });

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await expect(streamMessageById(adminPage, message.id)).toBeVisible();

    const hint = chatHint(chatStream(adminPage), message.id);
    await expect(hint).toBeVisible();
    await expect(hint).toContainText(HINT_LABEL);

    const sources = hint.getByRole("list", { name: "Sources", exact: true });
    await expect(sources.locator('[data-chat-hint-source="memory"]')).toHaveText(sourceLabel);
    await expect(sources.getByRole("link", { name: decisionTitle })).toHaveAttribute(
      "href",
      decisionPermalink,
    );

    const more = hint.getByRole("button", { name: "Show more", exact: true });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();

    const less = hint.getByRole("button", { name: "Show less", exact: true });
    await expect(less).toHaveAttribute("aria-expanded", "true");

    await hint.getByRole("button", { name: "Dismiss hint", exact: true }).click();
    await expect(hint).toHaveCount(0);
    await expect(streamMessageById(adminPage, message.id)).toBeVisible();

    await adminPage.reload({ waitUntil: "load" });
    await expect(circleChatShell(adminPage, "chat")).toBeVisible({ timeout: 30_000 });
    await expect(streamMessageById(adminPage, message.id)).toBeVisible({ timeout: 30_000 });
    await expect(chatHint(chatStream(adminPage), message.id)).toHaveCount(0);
  });

  test("a hint on a filed message shows in the conversation pane too", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Annual pricing ${shortId()}`,
    });
    const answer = `Annual plans are fifteen percent off ${shortId()}`;
    const [message] = await createChatMessages({
      circle: chatCircle,
      messages: [
        {
          authorMemberId: workspaceActors.user.memberId,
          conversation,
          text: `Did annual pricing change ${shortId()}`,
        },
      ],
    });

    if (message === undefined) throw new Error("Expected the seeded chat message");

    await createReplyHint({
      answer,
      citations: [],
      messageId: message.id,
      organizationId: workspaceActors.workspace.id,
      postId: conversation.id,
    });

    const pane = await openConversationPane({ page: adminPage, conversation });
    const hint = chatHint(pane, message.id);

    await expect(hint).toBeVisible({ timeout: 30_000 });
    await expect(hint).toContainText(answer);
  });
});
