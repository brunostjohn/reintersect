import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { loadedView } from "$e2e/fixtures/circleChatViews";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";

const DRAG_START_STEP_PX = 12;
const DRAG_STEPS = 12;

interface ViewUrlOptions {
  path: string;
  pane?: string;
  about?: boolean;
}

export const viewUrl =
  ({ path, pane, about = false }: ViewUrlOptions) =>
  (url: URL) =>
    url.pathname === path &&
    url.searchParams.get("c") === (pane ?? null) &&
    url.searchParams.has("about") === about;

export const paneCloseButton = (pane: Locator) =>
  pane.getByRole("button", { name: "Close conversation", exact: true });

export const livePaneTextbox = (pane: Locator) =>
  pane.locator("[data-chat-composer]:not([data-composer-placeholder])").getByRole("textbox");

export const blurActiveElement = (page: Page) =>
  page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

export const aboutToggle = (page: Page, circleName: string) =>
  page
    .locator('[data-circle-topbar="page"]')
    .getByRole("button", { name: `About ${circleName}`, exact: true });

export const aboutPanel = (page: Page, circle: Pick<TestCircle, "name" | "slug">) =>
  page
    .getByRole("region", { name: `About ${circle.name}`, exact: true })
    .and(page.locator(`[data-circle-about="${circle.slug}"]`));

export const aboutMembers = (panel: Locator) =>
  panel.getByRole("list", { name: "Circle members", exact: true });

export const conversationsTable = (page: Page) =>
  loadedView(page, "table").getByRole("table", { name: "Table", exact: true });

export const tableRows = (page: Page) =>
  loadedView(page, "table").locator('[role="row"][data-post-id]');

export const tableRowById = (page: Page, postId: string) =>
  loadedView(page, "table").locator(`[role="row"][data-post-id="${postId}"]`);

export const tableScroller = (page: Page) =>
  loadedView(page, "table").locator("[data-table-scroller]");

export const tableColumnHeader = (page: Page, name: string) =>
  conversationsTable(page).getByRole("columnheader", { name, exact: true });

export const postIdsTopToBottom = (rows: Locator) =>
  rows.evaluateAll((elements) =>
    elements
      .map((element) => ({
        id: element.getAttribute("data-post-id") ?? "",
        top: element.getBoundingClientRect().top,
      }))
      .sort((a, b) => a.top - b.top)
      .map(({ id }) => id),
  );

interface CreateChatConversationsOptions {
  authorMemberId: string;
  circle: Pick<TestCircle, "id" | "slug">;
  titles: readonly string[];
}

export const createChatConversations = ({
  authorMemberId,
  circle,
  titles,
}: CreateChatConversationsOptions) =>
  Effect.runPromise(
    Effect.forEach(titles, (title) =>
      Effect.promise(() => createChatConversation({ authorMemberId, circle, title })),
    ),
  );

export const getConversationCardState = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.conversationCard.findUniqueOrThrow({
      where: { id: postId },
      select: { phase: true, phaseSource: true, circleStatusId: true },
    });
  }).pipe(TestRuntime.runPromise);

const laidOutBox = async (locator: Locator) => {
  const box = await locator.boundingBox();

  if (box === null) throw new Error("Expected a laid-out element for the board drag");

  return box;
};

interface DragBoardCardOptions {
  page: Page;
  card: Locator;
  lane: Locator;
}

export const dragBoardCard = async ({ page, card, lane }: DragBoardCardOptions) => {
  const from = await laidOutBox(card);
  const to = await laidOutBox(lane);
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + DRAG_START_STEP_PX, start.y + DRAG_START_STEP_PX, {
    steps: 4,
  });
  await page.mouse.move(end.x, end.y, { steps: DRAG_STEPS });
  await expect(async () => {
    await page.mouse.move(end.x, end.y + 1);
    await expect(lane).toHaveAttribute("data-drop", "target", { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.mouse.up();
};
