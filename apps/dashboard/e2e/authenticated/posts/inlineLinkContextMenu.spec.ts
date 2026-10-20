import { expect } from "@playwright/test";
import { createPost } from "$e2e/fixtures";
import {
  EFFECT_TITLE,
  EFFECT_URL,
  seedWebRecord,
  stubWebResolve,
  referenceTest as test,
} from "$e2e/support/references";

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Chromium reproduces the native right-click focus regression; WebKit outside-menu dismissal needs separate investigation.",
);

for (const kind of ["mention", "externalReference"] as const) {
  test(`${kind} opens its context menu without flashing its preview`, async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const seeded = await seedWebRecord({
      organizationId: workspaceActors.workspace.id,
      url: EFFECT_URL,
      title: EFFECT_TITLE,
    });

    try {
      await stubWebResolve(adminPage, [seeded.details]);
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        contentJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "mention",
                  attrs: {
                    id: workspaceActors.user.memberId,
                    itemType: "person",
                    text: workspaceActors.user.name,
                  },
                },
                { type: "text", text: " recommends " },
                {
                  type: "externalReference",
                  attrs: {
                    provider: "web",
                    identifier: seeded.details.identifier,
                    url: EFFECT_URL,
                    title: EFFECT_TITLE,
                  },
                },
              ],
            },
          ],
        },
      });
      await post.navigateTo({ page: adminPage });

      const chip = adminPage.getByTestId("postContent").first().locator(`[data-type="${kind}"]`);
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("href", /.+/);
      await expect(chip).toHaveAttribute("aria-expanded", "false");

      const preview = await chip.evaluateHandle((element) => {
        const state = { opened: false };
        const observer = new MutationObserver((records) => {
          if (
            element.getAttribute("aria-expanded") === "true" ||
            records.some((record) => record.oldValue === "true")
          ) {
            state.opened = true;
          }
        });
        observer.observe(element, {
          attributes: true,
          attributeFilter: ["aria-expanded"],
          attributeOldValue: true,
        });

        return { state, observer };
      });

      await chip.click({ button: "right" });
      await expect(
        adminPage.getByRole("menuitem", { name: "Copy link", exact: true }),
      ).toBeVisible();
      await expect(
        adminPage.getByRole("menuitem", { name: "Open in new tab", exact: true }),
      ).toBeVisible();
      expect(await preview.evaluate(({ state }) => state.opened)).toBe(false);

      const menu = adminPage.getByRole("menu");
      await expect
        .poll(() => menu.evaluate((element) => element.contains(document.activeElement)))
        .toBe(true);
      await adminPage.getByTestId("postTitle").getByText(post.title, { exact: true }).click();
      await expect(menu).toBeHidden();
      await expect(chip).toHaveAttribute("aria-expanded", "false");
      await expect(chip).not.toBeFocused();
      expect(await preview.evaluate(({ state }) => state.opened)).toBe(false);

      await adminPage
        .context()
        .route(EFFECT_URL, (route) => route.fulfill({ body: "Reference destination" }));
      for (const action of ["Copy link", "Open in new tab"] as const) {
        await chip.click({ button: "right" });
        const item = adminPage.getByRole("menuitem", { name: action, exact: true });
        await expect(item).toBeVisible();
        if (action === "Open in new tab") {
          const popup = adminPage.waitForEvent("popup");
          await item.click();
          await (await popup).close();
        } else {
          await item.click();
        }
        await expect(menu).toBeHidden();
        await expect(chip).toHaveAttribute("aria-expanded", "false");
        await expect(chip).not.toBeFocused();
        expect(await preview.evaluate(({ state }) => state.opened)).toBe(false);
      }
      await preview.evaluate(({ observer }) => observer.disconnect());
      await preview.dispose();

      await chip.click({ button: "right" });
      await expect(
        adminPage.getByRole("menuitem", { name: "Copy link", exact: true }),
      ).toBeVisible();
      await expect
        .poll(() => menu.evaluate((element) => element.contains(document.activeElement)))
        .toBe(true);
      await adminPage.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(chip).toBeFocused();

      await chip.click({ button: "right" });
      const copyItem = adminPage.getByRole("menuitem", { name: "Copy link", exact: true });
      await expect(copyItem).toBeVisible();
      await copyItem.press("Enter");
      await expect(menu).toBeHidden();
      await expect(chip).toBeFocused();
      await adminPage.mouse.move(0, 0);
      await chip.press("Shift+Tab");
      await adminPage.keyboard.press("Tab");
      await expect(chip).toBeFocused();
      await expect(chip).toHaveAttribute("aria-expanded", "true");
    } finally {
      await seeded.cleanup();
    }
  });
}
