import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { createAppStreamViaApi, shortId, waitForCircleSidebarItem } from "$e2e/fixtures";
import {
  circleChatTest as base,
  openCircleChat,
  openConversationPane,
  paneOf,
} from "$e2e/fixtures/circleChat";
import {
  aboutPanel,
  aboutToggle,
  livePaneTextbox,
  paneCloseButton,
  viewUrl,
} from "$e2e/fixtures/circleChatPaneViews";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { circleSidebarRow, circleSubNav, openCircleSubNav } from "$e2e/fixtures/circleChatViews";
import { type CircleChatView, waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { createCircle, type TestCircle } from "$e2e/fixtures/db";

type PaneView = CircleChatView | "apps";

const SURFACE_TIMEOUT = { timeout: 30_000 };
const MOUNTED_MARK = "data-e2e-mounted";

const VIEW_SEGMENTS: Record<PaneView, string> = {
  chat: "",
  conversations: "/conversations",
  board: "/board",
  table: "/table",
  files: "/files",
  apps: "/app-streams",
};

interface SeededCircle {
  circle: TestCircle;
  conversation: ChatConversation;
}

interface PanePersistenceFixtures {
  home: SeededCircle;
  away: SeededCircle;
}

const test = base.extend<PanePersistenceFixtures>({
  home: async ({ adminPage, chatCircle, workspaceActors }, use) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });

    await createAppStreamViaApi({
      name: `Deploys ${shortId()}`,
      page: adminPage,
      slug: chatCircle.slug,
    });
    await use({ circle: chatCircle, conversation });
  },
  away: async ({ cleanupAfterPages, workspaceActors }, use) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    cleanupAfterPages.push(circle.deleteCircle);

    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Pricing page ${shortId()}`,
    });

    await use({ circle, conversation });
  },
});

const viewPath = (circle: Pick<TestCircle, "url">, view: PaneView) =>
  `${circle.url}${VIEW_SEGMENTS[view]}`;

const viewShell = (page: Page, view: PaneView) =>
  page.locator(`[data-circle-chat-shell="${view}"]`);

const anyPane = (page: Page) => page.locator("[data-circle-pane]");

interface SwitchViewOptions {
  page: Page;
  circle: TestCircle;
  view: PaneView;
}

const switchView = async ({ page, circle, view }: SwitchViewOptions) => {
  const row = circleSidebarRow(page, circle.id);

  await openCircleSubNav(row);
  await circleSubNav(row).locator(`[data-circle-view="${view}"]`).click();
  await expect(viewShell(page, view)).toBeVisible(SURFACE_TIMEOUT);
};

interface EnterCircleOptions {
  page: Page;
  circle: TestCircle;
}

const enterFromSidebar = async ({ page, circle }: EnterCircleOptions) => {
  await waitForCircleSidebarItem(page, circle.name);
  await circleSidebarRow(page, circle.id).getByTestId("circleButton").click();
  await expect(page).toHaveURL((url) => url.pathname === circle.url);
  await expect(viewShell(page, "chat")).toBeVisible(SURFACE_TIMEOUT);
};

const markMounted = (pane: Locator) =>
  pane.evaluate((element, mark) => element.setAttribute(mark, ""), MOUNTED_MARK);

test.describe("Circle chat pane across views and visits", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("an open conversation stays open across the circle's views, hides on Files and comes back", async ({
    adminPage,
    home,
  }) => {
    const { circle, conversation } = home;
    const draft = `Notes for the launch review ${shortId()}`;
    const pane = await openConversationPane({ page: adminPage, conversation });
    const textbox = livePaneTextbox(pane);

    await expect(textbox).toBeEditable(SURFACE_TIMEOUT);
    await textbox.click();
    await textbox.pressSequentially(draft);
    await expect(textbox).toContainText(draft);
    await markMounted(pane);

    for (const view of ["board", "table", "apps"] as const) {
      await switchView({ page: adminPage, circle, view });

      await expect(adminPage).toHaveURL(
        viewUrl({ path: viewPath(circle, view), pane: conversation.id }),
      );
      await expect(pane).toBeVisible();
      await expect(pane).toHaveAttribute(MOUNTED_MARK, "");
      await expect(livePaneTextbox(pane)).toContainText(draft);
    }

    await switchView({ page: adminPage, circle, view: "files" });

    await expect(adminPage).toHaveURL(viewUrl({ path: viewPath(circle, "files") }));
    await expect(anyPane(adminPage)).toHaveCount(0);

    await switchView({ page: adminPage, circle, view: "conversations" });

    await expect(adminPage).toHaveURL(
      viewUrl({ path: viewPath(circle, "conversations"), pane: conversation.id }),
    );
    await expect(pane).toBeVisible(SURFACE_TIMEOUT);
    await expect(livePaneTextbox(pane)).toContainText(draft, SURFACE_TIMEOUT);
  });

  test("About stays open across views too", async ({ adminPage, home }) => {
    const { circle } = home;
    const panel = aboutPanel(adminPage, circle);

    await openCircleChat({ page: adminPage, circle, view: "conversations" });
    await aboutToggle(adminPage, circle.name).click();
    await expect(panel).toBeVisible();

    await switchView({ page: adminPage, circle, view: "board" });

    await expect(adminPage).toHaveURL(viewUrl({ path: viewPath(circle, "board"), about: true }));
    await expect(panel).toBeVisible();

    await switchView({ page: adminPage, circle, view: "files" });
    await expect(panel).toHaveCount(0);

    await switchView({ page: adminPage, circle, view: "table" });
    await expect(panel).toBeVisible(SURFACE_TIMEOUT);
  });

  test("each circle reopens its own pane when you come back to it", async ({
    adminPage,
    home,
    away,
  }) => {
    const homePane = paneOf(adminPage, home.conversation);
    const awayPane = paneOf(adminPage, away.conversation);

    await openConversationPane({ page: adminPage, conversation: home.conversation });

    await enterFromSidebar({ page: adminPage, circle: away.circle });
    await expect(anyPane(adminPage)).toHaveCount(0);

    await openConversationPane({ page: adminPage, conversation: away.conversation });

    await enterFromSidebar({ page: adminPage, circle: home.circle });
    await expect(homePane).toBeVisible(SURFACE_TIMEOUT);
    await expect(awayPane).toHaveCount(0);
    await expect(adminPage).toHaveURL(
      viewUrl({ path: home.circle.url, pane: home.conversation.id }),
    );

    await enterFromSidebar({ page: adminPage, circle: away.circle });
    await expect(awayPane).toBeVisible(SURFACE_TIMEOUT);
    await expect(homePane).toHaveCount(0);

    await adminPage.goto(viewPath(home.circle, "board"), { waitUntil: "load" });
    await waitForAppStartup(adminPage);
    await expect(homePane).toBeVisible(SURFACE_TIMEOUT);
  });

  test("a closed pane stays closed when you come back", async ({ adminPage, home, away }) => {
    const pane = await openConversationPane({ page: adminPage, conversation: home.conversation });

    await paneCloseButton(pane).click();

    await expect(adminPage).toHaveURL(viewUrl({ path: home.circle.url }));
    await expect(anyPane(adminPage)).toHaveCount(0);

    await switchView({ page: adminPage, circle: home.circle, view: "board" });
    await expect(anyPane(adminPage)).toHaveCount(0);

    await enterFromSidebar({ page: adminPage, circle: away.circle });
    await enterFromSidebar({ page: adminPage, circle: home.circle });
    await expect(anyPane(adminPage)).toHaveCount(0);

    await adminPage.goto(viewPath(home.circle, "table"), { waitUntil: "load" });
    await waitForAppStartup(adminPage);
    await expect(viewShell(adminPage, "table")).toBeVisible(SURFACE_TIMEOUT);
    await expect(anyPane(adminPage)).toHaveCount(0);
  });
});
