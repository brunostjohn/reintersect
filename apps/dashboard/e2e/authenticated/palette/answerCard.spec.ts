import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  createCircle,
  createPost,
  createTestPostDecision,
  seededTest as test,
} from "$e2e/fixtures";

const QUESTION = "who owns billing";

const ANSWER_BODY = {
  answer: "Billing and invoicing sit with the platform circle.",
  citations: [
    {
      kind: "memory",
      memoryId: "e2ememoryone",
      memoryKind: "knowledge",
      recordedOn: Date.UTC(2026, 2, 10),
      sourceLabel: "Conversation: Billing handover",
      text: "The platform circle owns billing and invoicing.",
      permalink: null,
    },
    {
      kind: "conversation",
      conversationId: "e2epostone",
      title: "Billing handover",
      snippet: "We agreed the platform circle takes billing and invoicing from March.",
      permalink: "/circles/platform/conversation/e2epostone",
      date: Date.UTC(2026, 2, 14),
    },
  ],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 820,
};

interface AnswerStub {
  status: number;
  body: unknown;
}

const stubKeywordPass = (page: Page) =>
  page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 0,
        hits: [],
        limit: 50,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );

const answerEvents = (answer: unknown) =>
  [{ kind: "sources" }, { kind: "answer", answer }]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

const stubAnswer = (page: Page, stub: AnswerStub) =>
  page.route("**/search/answer/stream", (route) => {
    if (stub.status === 204) return route.fulfill({ status: stub.status });
    if (stub.status !== 200) {
      return route.fulfill({
        status: stub.status,
        contentType: "application/json",
        body: JSON.stringify(stub.body),
      });
    }

    return route.fulfill({
      status: stub.status,
      contentType: "text/event-stream",
      body: answerEvents(stub.body),
    });
  });

const answerCard = (page: Page) => page.getByRole("region", { name: "Answer" });

const askQuestion = async (page: Page) => {
  await page.locator("body").press("ControlOrMeta+K");

  const palette = page.getByRole("dialog", { name: "Search" });
  await palette.getByPlaceholder("Search or ask a question…").fill(QUESTION);

  return palette;
};

test.describe("palette answer card", () => {
  test("shows the answer and its citations", async ({ adminPage }) => {
    await stubKeywordPass(adminPage);
    await stubAnswer(adminPage, { status: 200, body: ANSWER_BODY });
    await askQuestion(adminPage);

    const card = answerCard(adminPage);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card.getByText(ANSWER_BODY.answer)).toBeVisible();
    await expect(card.getByText("The platform circle owns billing and invoicing.")).toBeVisible();
    await expect(card.getByRole("option", { name: /Billing handover/ })).toHaveAttribute(
      "href",
      "/circles/platform/conversation/e2epostone",
    );
  });

  test("shows the decision card for a decision citation", async ({ adminPage }) => {
    const circle = await createCircle({
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
    });

    try {
      const post = await createPost({ authorMemberId: BRUNO_MEMBER_ID, circle });
      const { decisionId, titleText } = await createTestPostDecision({
        post,
        resolvedByMemberId: BRUNO_MEMBER_ID,
      });

      await stubKeywordPass(adminPage);
      await stubAnswer(adminPage, {
        status: 200,
        body: {
          ...ANSWER_BODY,
          citations: [
            {
              kind: "decision",
              decisionId,
              postId: post.id,
              teamSlug: circle.slug,
              title: titleText,
              permalink: post.url,
            },
          ],
        },
      });
      await askQuestion(adminPage);

      const card = answerCard(adminPage);
      await expect(card.getByRole("heading", { name: titleText })).toBeVisible({ timeout: 15_000 });
      await expect(card.getByRole("option", { name: /Open the conversation/ })).toHaveAttribute(
        "href",
        post.url,
      );
    } finally {
      await circle.deleteCircle();
    }
  });

  test("stays away when there is nothing to answer", async ({ adminPage }) => {
    await stubKeywordPass(adminPage);
    await stubAnswer(adminPage, { status: 204, body: undefined });

    const answered = adminPage.waitForRequest((request) =>
      request.url().includes("/search/answer"),
    );
    await askQuestion(adminPage);
    await answered;

    await expect(answerCard(adminPage)).toHaveCount(0);
  });

  test("offers a retry when the answer fails", async ({ adminPage }) => {
    const stub: AnswerStub = { status: 500, body: { message: "The answer failed" } };

    await stubKeywordPass(adminPage);
    await stubAnswer(adminPage, stub);
    await askQuestion(adminPage);

    const card = answerCard(adminPage);
    await expect(card.getByText("Couldn't answer that. Try again.")).toBeVisible({
      timeout: 15_000,
    });

    stub.status = 200;
    stub.body = ANSWER_BODY;
    await card.getByRole("option", { name: "Try again" }).click();

    await expect(card.getByText(ANSWER_BODY.answer)).toBeVisible();
  });

  test("a citation closes the palette and navigates", async ({ adminPage }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
    });

    try {
      const post = await createPost({ authorMemberId: BRUNO_MEMBER_ID, circle });

      await stubKeywordPass(adminPage);
      await stubAnswer(adminPage, {
        status: 200,
        body: {
          ...ANSWER_BODY,
          citations: [
            {
              kind: "conversation",
              conversationId: post.id,
              title: post.title,
              snippet: "The platform circle takes billing and invoicing from March.",
              permalink: post.url,
              date: Date.now(),
            },
          ],
        },
      });
      const palette = await askQuestion(adminPage);

      const card = answerCard(adminPage);
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole("option", { name: `Open ${post.title}` }).click();

      await expect(palette).toBeHidden();
      await expect(adminPage).toHaveURL(post.url);
      await expect(adminPage.getByTestId("postTitle")).toHaveText(post.title);
    } finally {
      await circle.deleteCircle();
    }
  });
});
