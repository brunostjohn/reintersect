import type { Locator, Page } from "@playwright/test";
import { makeComment, makeThreadReply } from "$e2e/fixtures/comments";
import { getMessageContentText } from "$e2e/fixtures/db";
import { makePostThroughUI } from "$e2e/fixtures/posts";
import { shortId } from "$e2e/fixtures/shortId";
import { fillEditor } from "$e2e/fixtures/tiptap";
import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  LOADTEST_THREAD_URL,
  parkAtEnd,
  settleSurface,
  smoothScrollMainTo,
  test,
  VIRTUAL_SCROLLER_SELECTOR,
} from "$e2e/fixtures/virtualLists";

const scrollDmToFraction = (page: Page, fraction: number) =>
  page.evaluate(
    ({ target, scrollerSelector }) => {
      const row = document.querySelector("[data-vrow-index]");
      const scroller = row?.closest(scrollerSelector);
      if (!scroller) throw new Error("dm scroller missing");
      scroller.scrollTop = scroller.scrollHeight * target;
    },
    { target: fraction, scrollerSelector: VIRTUAL_SCROLLER_SELECTOR },
  );

const visibleOwnDmMessage = async (page: Page, excludeKey?: string) => {
  const found = await page.waitForFunction(
    ({ excluded, scrollerSelector }) => {
      const row = document.querySelector("[data-vrow-index]");
      const scroller = row?.closest(scrollerSelector);
      if (!scroller) return null;
      const bounds = scroller.getBoundingClientRect();
      for (const wrapper of document.querySelectorAll("[data-vrow-key]")) {
        const key = wrapper.getAttribute("data-vrow-key");
        if (key === null || key === excluded) continue;
        const rect = wrapper.getBoundingClientRect();
        const overlaps = rect.bottom > bounds.top + 80 && rect.top < bounds.bottom - 80;
        if (!overlaps) continue;
        if (!wrapper.querySelector("[data-chat-message][data-chat-own]")) continue;
        return key;
      }
      return null;
    },
    { excluded: excludeKey ?? null, scrollerSelector: VIRTUAL_SCROLLER_SELECTOR },
    { timeout: 20_000 },
  );
  return found.jsonValue() as Promise<string>;
};

interface ChooseRowActionOptions {
  page: Page;
  row: Locator;
  action: "Edit" | "Delete";
}

const chooseRowAction = async ({ page, row, action }: ChooseRowActionOptions) => {
  const menu = page.getByRole("menu");

  await expect(async () => {
    await row.locator("[data-chat-body]").click({ button: "right" });
    await expect(menu).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  await menu.getByRole("menuitem", { name: action, exact: true }).click();
  await expect(menu).toBeHidden();
};

const nearbyParentReplyId = async (page: Page) => {
  const found = await page.waitForFunction(
    () => {
      const main = document.getElementById("main-content");
      if (!main) return null;
      const bounds = main.getBoundingClientRect();
      const midpoint = (bounds.top + bounds.bottom) / 2;
      const parents = [...main.querySelectorAll('[id^="reply-"]:not([id*="-subreply-"])')];
      return (
        parents.sort(
          (left, right) =>
            Math.abs(left.getBoundingClientRect().top - midpoint) -
            Math.abs(right.getBoundingClientRect().top - midpoint),
        )[0]?.id ?? null
      );
    },
    undefined,
    { timeout: 20_000 },
  );
  return found.jsonValue() as Promise<string>;
};

test("dm: editing and deleting old own messages reconciles the deep history", async ({
  virtualPage,
}) => {
  test.fixme(
    true,
    "editing a replica-evicted DM never persists: the optimistic mutator fails on the locally missing row and the mutation is never pushed, so the DB keeps the old content (verified via getMessageContentText). Needs a mutation-layer decision.",
  );
  test.setTimeout(180_000);
  await virtualPage.goto(`/people/${AUSTIN_MEMBER_ID}`, { waitUntil: "load" });
  await settleSurface(virtualPage);

  for (const fraction of [0.5, 0.25, 0.1]) {
    await scrollDmToFraction(virtualPage, fraction);
    await virtualPage.waitForTimeout(1500);
  }
  await settleSurface(virtualPage);

  const probe = await virtualPage.evaluate(() => {
    const wrappers = [...document.querySelectorAll("[data-vrow-key]")];
    return {
      wrappers: wrappers.length,
      withEdit: wrappers.filter((w) => w.querySelector("[data-chat-message][data-chat-own]"))
        .length,
      hidden: wrappers.filter((w) => w.firstElementChild?.getAttribute("aria-hidden") === "true")
        .length,
      ariaLabels: [
        ...new Set(
          [...document.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")),
        ),
      ].slice(0, 12),
    };
  });
  console.log(`dm-probe: ${JSON.stringify(probe)}`);

  const editKey = await visibleOwnDmMessage(virtualPage);
  const editRow = virtualPage.locator(`[data-vrow-key="${editKey}"]`);
  const marker = `edited-${shortId()}`;
  await chooseRowAction({ page: virtualPage, row: editRow, action: "Edit" });

  const editor = editRow.getByRole("textbox");
  await expect(editor).toBeVisible();
  await editor.click();
  await editor.pressSequentially(` ${marker}`);
  await expect(editor).toContainText(marker);
  await editRow.getByRole("button", { name: /to save$/ }).click();
  await expect(editor).not.toBeVisible({ timeout: 5000 });

  await expect
    .poll(async () => (await getMessageContentText(editKey)).includes(marker), {
      timeout: 15_000,
    })
    .toBe(true);

  await expect(editRow.getByText(marker)).toBeVisible({ timeout: 10_000 });
  await virtualPage.waitForTimeout(2500);
  await expect(editRow.getByText(marker)).toBeVisible();

  const deleteKey = await visibleOwnDmMessage(virtualPage, editKey);
  const deleteRow = virtualPage.locator(`[data-vrow-key="${deleteKey}"]`);
  await chooseRowAction({ page: virtualPage, row: deleteRow, action: "Delete" });
  await virtualPage
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();

  await expect(virtualPage.locator(`[data-vrow-key="${deleteKey}"]`)).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(editRow.getByText(marker)).toBeVisible();
  await expectNoBoundary(virtualPage);
});

test("thread: a subreply sent mid-thread in a huge conversation lands under its parent", async ({
  virtualPage,
}) => {
  test.setTimeout(180_000);
  await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await smoothScrollMainTo(virtualPage, 0.45);
  await virtualPage.waitForTimeout(2000);
  await settleSurface(virtualPage);

  const parentId = await nearbyParentReplyId(virtualPage);
  const parent = virtualPage.locator(`[id="${parentId}"]`);
  const content = `E2E park subreply ${shortId()}`;
  await parent.scrollIntoViewIfNeeded();
  await parent.hover({ position: { x: 120, y: 40 } });
  await parent.getByRole("button", { name: "Reply", exact: true }).click();

  const composer = virtualPage.getByTestId("post-floating-composer");
  await fillEditor({ locator: composer, text: content });
  await composer.getByTestId("sendReplyButton").click();

  const subreply = virtualPage
    .locator(`[id^="${parentId}-subreply-"]`)
    .filter({ hasText: content });
  await expect(subreply).toBeVisible({ timeout: 15_000 });
  await expect(parent).toBeVisible();

  const parentBox = await parent.boundingBox();
  const subreplyBox = await subreply.boundingBox();
  expect(subreplyBox?.y ?? 0).toBeGreaterThan(parentBox?.y ?? Number.POSITIVE_INFINITY);
  await expectNoBoundary(virtualPage);
});

test("thread: deleting an own reply removes its whole block including subreplies", async ({
  virtualPage,
}) => {
  test.setTimeout(180_000);
  await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  await parkAtEnd(virtualPage);

  const { content: parentContent, deleteComment } = await makeComment({ page: virtualPage });
  const { content: subreplyContent } = await makeThreadReply({
    page: virtualPage,
    parentCommentText: parentContent,
  });

  await deleteComment();

  await expect(virtualPage.getByText(subreplyContent)).toHaveCount(0, { timeout: 10_000 });
  await expectNoBoundary(virtualPage);
});

test("notifications: archiving deep in the list removes the row under the active filter", async ({
  virtualPage,
}) => {
  test.setTimeout(180_000);
  await virtualPage.goto("/", { waitUntil: "load" });
  await settleSurface(virtualPage);

  await smoothScrollMainTo(virtualPage, 0.6);
  await virtualPage.waitForTimeout(2000);
  await settleSurface(virtualPage);

  const key = await virtualPage
    .waitForFunction(
      () => {
        const main = document.getElementById("main-content");
        if (!main) return null;
        const bounds = main.getBoundingClientRect();
        for (const wrapper of document.querySelectorAll("[data-vrow-key]")) {
          const rect = wrapper.getBoundingClientRect();
          if (rect.top >= bounds.top + 60 && rect.bottom <= bounds.bottom - 60) {
            return wrapper.getAttribute("data-vrow-key");
          }
        }
        return null;
      },
      undefined,
      { timeout: 20_000 },
    )
    .then((handle) => handle.jsonValue() as Promise<string>);

  const row = virtualPage.locator(`[data-vrow-key="${key}"]`);
  await row.hover();
  await row
    .locator("button", { has: virtualPage.locator(".lucide-ellipsis") })
    .first()
    .click();
  await virtualPage.getByRole("menuitem", { name: "Archive" }).click();

  await expect(virtualPage.locator(`[data-vrow-key="${key}"]`)).toHaveCount(0, {
    timeout: 10_000,
  });

  await virtualPage.goto("/?archived=true", { waitUntil: "load" });
  await settleSurface(virtualPage, 1);

  const archivedRow = virtualPage.locator(`[data-vrow-key="${key}"]`);
  await expect(archivedRow).toBeVisible({ timeout: 15_000 });
  await archivedRow.hover();
  await archivedRow
    .locator("button", { has: virtualPage.locator(".lucide-ellipsis") })
    .first()
    .click();
  await virtualPage.getByRole("menuitem", { name: "Unarchive" }).click();

  await expect(virtualPage.locator(`[data-vrow-key="${key}"]`)).toHaveCount(0, {
    timeout: 10_000,
  });
  await expectNoBoundary(virtualPage);
});

test("feed: deleting an own post removes its conversation everywhere", async ({ virtualPage }) => {
  test.setTimeout(180_000);
  const failures: string[] = [];
  virtualPage.on("pageerror", (error) => failures.push(error.stack ?? String(error)));
  const { deletePost } = await makePostThroughUI({
    page: virtualPage,
    circle: "frens",
    postTitle: "E2E delete lifecycle",
    postContent: `Post body ${shortId()}`,
  });

  try {
    await deletePost();
  } catch (error) {
    throw new Error(`${String(error)}\npage failures: ${JSON.stringify(failures)}`);
  }
  expect(failures).toEqual([]);
  await expectNoBoundary(virtualPage);
});
