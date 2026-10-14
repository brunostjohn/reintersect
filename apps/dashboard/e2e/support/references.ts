import type { WebCrawlStatus, WebReferenceDetails } from "@reintersect/effect/schema";
import { expect, type Locator, type Page } from "@playwright/test";
import { linkHostname, normalizeLinkUrl } from "@reintersect/effect/links";
import {
  createCircle,
  deleteTestConnectorResource,
  fillEditor,
  isolatedTest,
  shortId,
  type TestCircle,
  writeTestConnectorResource,
} from "$e2e/fixtures";

export const EFFECT_URL = "https://effect.website/";

export const EFFECT_TITLE = "Effect, the missing TypeScript standard library";

export const referenceTest = isolatedTest.extend<{ circle: TestCircle }>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await use(circle);
    } finally {
      await circle.deleteCircle();
    }
  },
});

interface WebDetailsOptions {
  url: string;
  title: string;
  crawlStatus?: WebCrawlStatus;
}

export const webDetails = ({ url, title, crawlStatus = "ready" }: WebDetailsOptions) => {
  const identifier = normalizeLinkUrl(url);
  const host = linkHostname(url);
  const ready = crawlStatus === "ready";

  return {
    provider: "web",
    kind: "page",
    identifier,
    url,
    title: ready ? title : host,
    description: ready ? `${title} explained in one short paragraph.` : null,
    webPageId: `web_page_${shortId()}`,
    host,
    siteName: ready ? title : null,
    ogType: ready ? "website" : null,
    publishedAt: null,
    author: null,
    lang: ready ? "en" : null,
    contentType: ready ? "text/html" : null,
    canonicalUrl: ready ? identifier : null,
    finalUrl: ready ? identifier : null,
    image: null,
    favicon: null,
    crawlStatus,
    failure: crawlStatus === "failed" ? "unreachable" : null,
    fetchedAt: new Date().toISOString(),
  } satisfies WebReferenceDetails;
};

interface SeedWebRecordOptions extends WebDetailsOptions {
  organizationId: string;
}

export const seedWebRecord = async ({ organizationId, ...options }: SeedWebRecordOptions) => {
  const details = webDetails(options);
  const externalRef = await writeTestConnectorResource({ details, organizationId });

  return {
    details,
    cleanup: () => deleteTestConnectorResource({ externalRef, organizationId }),
  };
};

interface IntegrationsRequest {
  id: string;
  tag: string;
  payload?: { target?: { provider?: string; identifier?: string } };
}

const exitLine = (requestId: string, value: unknown) =>
  `${JSON.stringify({ _tag: "Exit", requestId, exit: { _tag: "Success", value } })}\n`;

export const stubWebResolve = (page: Page, records: ReadonlyArray<WebReferenceDetails>) =>
  page.route("**/rpc/integrations", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const request = JSON.parse(firstLine) as IntegrationsRequest;
    const target = request.payload?.target;
    const record = records.find(
      ({ identifier }) => target?.provider === "web" && target.identifier === identifier,
    );

    if (!record) {
      await route.fallback();
      return;
    }

    if (request.tag === "RefreshExternalReference") {
      await route.fulfill({
        contentType: "application/ndjson",
        body: exitLine(request.id, { status: "fresh", syncedAt: null, retryAt: null }),
      });
      return;
    }

    if (request.tag !== "ResolveExternalReference") {
      await route.fallback();
      return;
    }

    await route.fulfill({
      contentType: "application/ndjson",
      body: exitLine(request.id, record),
    });
  });

export const pasteUrl = (textbox: Locator, url: string) =>
  textbox.evaluate((element, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    element.dispatchEvent(event);
  }, url);

export const referencePasteMenu = (page: Page) => page.getByRole("menu", { name: "Paste link as" });

export const pasteMenuRow = (page: Page, display: "link" | "chip" | "block") =>
  referencePasteMenu(page).locator(`[role="menuitem"][data-display="${display}"]`);

export const referenceChips = (scope: Locator) => scope.locator('[data-type="externalReference"]');

export const referenceBlocks = (scope: Locator) => scope.locator('[data-type="referenceBlock"]');

export const linkTo = (scope: Locator, url: string) => scope.locator(`a[href="${url}"]`);

export const openConversationComposer = async (page: Page, circle: TestCircle) => {
  await circle.navigateTo({ page });
  await page.getByTestId("circleComposerButton").click();
  await page.getByRole("dialog").waitFor();
  await fillEditor({
    locator: page.getByTestId("titleEditor"),
    text: `References ${shortId()}`,
  });

  const textbox = page.getByTestId("contentEditor").getByRole("textbox");
  await expect(textbox).toBeVisible();
  await textbox.click();

  return textbox;
};

export const pasteIntoComposer = async (textbox: Locator, url: string) => {
  const page = textbox.page();

  await pasteUrl(textbox, url);
  await expect(referencePasteMenu(page)).toBeVisible();
};

export const UNDO = "ControlOrMeta+z";
