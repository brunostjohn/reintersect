import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createAppStreamViaApi,
  postAppStreamEvent,
  shortId,
} from "$e2e/fixtures";
import { circleChatTest as base, chooseMenuItem, openMenuFrom } from "$e2e/fixtures/circleChat";
import {
  appLogEmpty,
  appLogRow,
  appLogRows,
  appLogScreen,
  getPostPromotedAt,
  openAppLog,
} from "$e2e/fixtures/circleChatSources";
import { conversationPane } from "$e2e/fixtures/circleSurface";

const SYNC_TIMEOUT = { timeout: 30_000 };

interface SeededEvent {
  body: string;
  conversationId: string;
  title: string;
}

interface SeededStreams {
  deploysId: string;
  deploysName: string;
  deploy: SeededEvent;
  rollback: SeededEvent;
  alert: SeededEvent;
}

const test = base.extend<{ streams: SeededStreams }>({
  streams: async ({ adminPage, chatCircle, request }, use) => {
    const id = shortId();
    const deploysName = `Deploys ${id}`;
    const deploys = await createAppStreamViaApi({
      name: deploysName,
      page: adminPage,
      slug: chatCircle.slug,
    });
    const alerts = await createAppStreamViaApi({
      name: `Alerts ${id}`,
      page: adminPage,
      slug: chatCircle.slug,
    });
    const post = async (url: string, title: string) => {
      const body = `${title} details ${shortId()}`;
      const event = await postAppStreamEvent({ body, request, title, url });

      return { body, conversationId: event.conversation_id, title };
    };

    await use({
      deploysId: deploys.id,
      deploysName,
      deploy: await post(deploys.url, `Checkout deploy ${id}`),
      rollback: await post(deploys.url, `Search rollback ${id}`),
      alert: await post(alerts.url, `Latency alert ${id}`),
    });
  },
});

const expectRowsFor = async (page: Page, events: readonly SeededEvent[]) => {
  for (const event of events) {
    await expect(appLogRow(page, event.body)).toHaveCount(1, SYNC_TIMEOUT);
  }
};

test.describe("Circle chat app streams log", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("a circle without app streams offers to add one", async ({ adminPage, chatCircle }) => {
    await openAppLog({ page: adminPage, circle: chatCircle });

    await expect(
      adminPage.getByText("No app streams in this circle.", { exact: true }),
    ).toBeVisible(SYNC_TIMEOUT);
    await expect(adminPage.getByRole("link", { name: "Add an app stream" })).toBeVisible();
  });

  test("a stream with no events says where events will show", async ({ adminPage, chatCircle }) => {
    await createAppStreamViaApi({
      name: `Builds ${shortId()}`,
      page: adminPage,
      slug: chatCircle.slug,
    });

    await openAppLog({ page: adminPage, circle: chatCircle });

    await expect(appLogEmpty(adminPage)).toBeVisible(SYNC_TIMEOUT);
    await expect(appLogEmpty(adminPage)).toHaveAttribute("data-app-log-empty", "all");
    await expect(appLogEmpty(adminPage)).toContainText(
      "Events from your app streams show up here as they arrive.",
    );
  });

  test("every event is a row, and the app filter narrows the log to one stream", async ({
    adminPage,
    chatCircle,
    streams,
  }) => {
    await openAppLog({ page: adminPage, circle: chatCircle });
    await expect(appLogScreen(adminPage)).toBeVisible(SYNC_TIMEOUT);
    await expectRowsFor(adminPage, [streams.deploy, streams.rollback, streams.alert]);
    await expect(appLogRows(adminPage)).toHaveCount(3);

    const filter = adminPage.getByRole("button", { name: "Filter by app", exact: true });
    await openMenuFrom({ page: adminPage, trigger: filter });
    await adminPage
      .locator(`[data-app-log-stream-option="${streams.deploysId}"]`)
      .getByRole("menuitemcheckbox")
      .first()
      .click();
    await adminPage.keyboard.press("Escape");

    await expect(adminPage).toHaveURL(
      (url) => url.searchParams.getAll("stream").join(",") === streams.deploysId,
    );
    await expect(filter).toHaveAttribute("data-app-log-stream-filter", "1");
    await expect(filter).toContainText(streams.deploysName);
    await expect(appLogRow(adminPage, streams.alert.body)).toHaveCount(0, SYNC_TIMEOUT);
    await expectRowsFor(adminPage, [streams.deploy, streams.rollback]);
  });

  test("searching narrows the log to matching titles", async ({
    adminPage,
    chatCircle,
    streams,
  }) => {
    const query = streams.alert.title;

    await openAppLog({ page: adminPage, circle: chatCircle });
    await expect(appLogScreen(adminPage)).toBeVisible(SYNC_TIMEOUT);
    await expectRowsFor(adminPage, [streams.deploy, streams.rollback, streams.alert]);

    await adminPage.getByRole("searchbox", { name: "Search titles" }).fill(query);

    await expect(adminPage).toHaveURL((url) => url.searchParams.get("q") === query);
    await expect(appLogRow(adminPage, streams.deploy.body)).toHaveCount(0, SYNC_TIMEOUT);
    await expect(appLogRow(adminPage, streams.rollback.body)).toHaveCount(0);
    await expectRowsFor(adminPage, [streams.alert]);
  });

  test("Move to chat, then the event opens its conversation in the pane", async ({
    adminPage,
    chatCircle,
    streams,
  }) => {
    const { conversationId } = streams.deploy;

    await openAppLog({ page: adminPage, circle: chatCircle });
    await expect(appLogScreen(adminPage)).toBeVisible(SYNC_TIMEOUT);

    const row = appLogRow(adminPage, streams.deploy.body);
    await expect(row).toHaveAttribute("data-app-log-thread", conversationId, SYNC_TIMEOUT);
    await expect(row).not.toHaveAttribute("data-app-log-moved", "");

    await openMenuFrom({ page: adminPage, trigger: row.locator("[data-app-log-row-menu]") });
    await chooseMenuItem({ page: adminPage, name: "Move to chat" });

    await expect(row).toHaveAttribute("data-app-log-moved", "");
    await awaitServerMutations(adminPage);
    await expect.poll(() => getPostPromotedAt(conversationId)).not.toBeNull();

    await row.locator("[data-app-log-text]").click();

    await expect(adminPage).toHaveURL(
      (url) =>
        url.pathname === `${chatCircle.url}/app-streams` &&
        url.searchParams.get("c") === conversationId,
    );
    await expect(conversationPane(adminPage, conversationId)).toBeVisible(SYNC_TIMEOUT);
  });
});
