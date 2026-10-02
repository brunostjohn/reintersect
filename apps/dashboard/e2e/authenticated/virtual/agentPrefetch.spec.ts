import { conversationRows } from "$e2e/authenticated/agents/helpers";
import {
  conversationListRow,
  SHARED_ACTIVE_ID,
  SHARED_ACTIVE_URL,
} from "$e2e/authenticated/agents/sharing/helpers";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { expect, expectNoBoundary, newVirtualContext, test } from "$e2e/fixtures/virtualLists";

test("opens an agent conversation on immediate click and revisit without hover waiting", async ({
  virtualPage,
}) => {
  await virtualPage.goto("/agents/all?filter=sharedByMe", { waitUntil: "load" });
  await conversationListRow(virtualPage, SHARED_ACTIVE_ID).click();
  await expect(virtualPage).toHaveURL(new RegExp(`${SHARED_ACTIVE_URL}$`));
  await expect(conversationRows(virtualPage)).toHaveCount(4, { timeout: 15_000 });
  await expectNoBoundary(virtualPage);

  await virtualPage.goBack();
  await conversationListRow(virtualPage, SHARED_ACTIVE_ID).click();
  await expect(conversationRows(virtualPage)).toHaveCount(4, { timeout: 15_000 });
  await expectNoBoundary(virtualPage);
});

test("opens an agent conversation by phone tap without hover", async ({ browser }) => {
  const context = await newVirtualContext(browser, PHONE_CONTEXT_OPTIONS);
  try {
    const page = await context.newPage();
    await page.goto("/agents/all?filter=sharedByMe", { waitUntil: "load" });
    await conversationListRow(page, SHARED_ACTIVE_ID).tap();
    await expect(page).toHaveURL(new RegExp(`${SHARED_ACTIVE_URL}$`));
    await expect(conversationRows(page)).toHaveCount(4, { timeout: 15_000 });
    await expectNoBoundary(page);
  } finally {
    await context.close();
  }
});
