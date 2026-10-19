import { expect } from "@playwright/test";
import {
  createCircle,
  createPost,
  createTestPostDecision,
  isolatedTest,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS, PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const test = isolatedTest.extend<{ circle: TestCircle }>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
      name: `Resolution history ${shortId()}`,
    });

    await use(circle);
    await circle.deleteCircle();
  },
});

for (const device of ["desktop", "phone"] as const) {
  test.describe(device, () => {
    test.use({
      adminContext: async ({ browser, workspaceActors }, use) => {
        const context = await browser.newContext({
          ...(device === "phone" ? PHONE_CONTEXT_OPTIONS : DESKTOP_CONTEXT_OPTIONS),
          storageState: workspaceActors.adminStorageState,
        });
        await use(context);
        await context.close();
      },
    });

    test("resolution reorders the feed and opens its saved decision after replacement", async ({
      adminPage,
      circle,
      workspaceActors,
    }, testInfo) => {
      const olderPost = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        title: `Original conversation ${shortId()}`,
      });
      const newerPost = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        title: `Newer conversation ${shortId()}`,
      });
      await circle.navigateTo({ page: adminPage });

      const olderLink = adminPage.locator(`[data-vrow-key="${olderPost.id}"]`);
      const newerLink = adminPage.locator(`[data-vrow-key="${newerPost.id}"]`);
      await expect(olderLink).toBeVisible();
      await expect(newerLink).toBeVisible();
      await expect
        .poll(async () => {
          const older = await olderLink.boundingBox();
          const newer = await newerLink.boundingBox();
          return older !== null && newer !== null && newer.y < older.y;
        })
        .toBe(true);

      await createTestPostDecision({
        post: olderPost,
        resolvedByMemberId: workspaceActors.admin.memberId,
        titleText: "Ship the small rollout",
        summaryText: "Keep the original rollout limited to the pilot circle.",
        commentCountAtResolve: 15,
        participantMemberIds: [workspaceActors.admin.memberId, workspaceActors.user.memberId],
        resolutionNote: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "The pilot owner will report results on Friday." }],
            },
          ],
        },
        document: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Keep the original rollout limited to the pilot circle." },
              ],
            },
            ...Array.from({ length: 20 }, (_, index) => ({
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: `Rollout consideration ${index + 1}: The team will measure notification volume, review the delivery results with the pilot circle, and keep the recovery procedure documented before broadening access.`,
                },
              ],
            })),
          ],
        },
      });
      await expect
        .poll(async () => {
          const older = await olderLink.boundingBox();
          const newer = await newerLink.boundingBox();
          return older !== null && newer !== null && older.y < newer.y;
        })
        .toBe(true);

      await olderPost.navigateTo({ page: adminPage });
      const decisionTrigger = adminPage.getByRole("button", { name: "View decision", exact: true });
      await expect(decisionTrigger).toHaveCount(1, { timeout: 30_000 });
      if (device === "phone") {
        await decisionTrigger.tap();
      } else {
        const currentPreview = adminPage.getByRole("dialog", {
          name: "Decision preview",
          exact: true,
        });
        await expect(async () => {
          await adminPage.mouse.move(0, 0);
          await decisionTrigger.hover();
          await expect(currentPreview).toBeVisible({ timeout: 1500 });
        }).toPass({ timeout: 10_000 });
        await expect(currentPreview).toContainText("Ship the small rollout");
        await expect(currentPreview).not.toContainText("Superseded");
        await expect(currentPreview).toContainText("Based on 15 replies from 2 contributors");
        await adminPage.screenshot({
          path: testInfo.outputPath("resolution-preview-current.png"),
          animations: "disabled",
        });
        await currentPreview
          .getByRole("button", { name: "Open decision: Ship the small rollout", exact: true })
          .click();
      }

      const activeDialog = adminPage.getByRole("dialog", { name: "Decision", exact: true });
      await expect(activeDialog).toBeVisible();
      await expect(activeDialog).not.toContainText("Historical");
      await expect(activeDialog).not.toContainText("Superseded");
      await expect(activeDialog).toHaveCSS("opacity", "1");
      await expect(activeDialog).toBeInViewport({ ratio: 0.999 });
      await adminPage.screenshot({
        path: testInfo.outputPath(`active-decision-${device}.png`),
        animations: "disabled",
      });
      const viewport = activeDialog
        .getByRole("region", { name: "Decision content" })
        .locator("[data-scroll-area-viewport]");
      await expect
        .poll(() => viewport.evaluate((element) => element.scrollHeight > element.clientHeight))
        .toBe(true);
      if (device === "phone") {
        const bounds = await viewport.boundingBox();
        if (bounds === null) throw new Error("Decision viewport has no bounds");
        const touch = await adminPage.context().newCDPSession(adminPage);
        const x = bounds.x + bounds.width / 2;
        const startY = bounds.y + bounds.height * 0.8;
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y: startY }],
        });
        for (const fraction of [0.15, 0.3, 0.45, 0.6]) {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: startY - bounds.height * fraction }],
          });
        }
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await touch.detach();
      } else {
        await viewport.hover();
        await adminPage.mouse.wheel(0, 600);
      }
      await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await viewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      const footer = activeDialog.getByText("Based on 15 replies from 2 contributors");
      await expect(footer).toBeInViewport();
      await activeDialog.getByRole("button", { name: "with note" }).click();
      const note = activeDialog.getByText("The pilot owner will report results on Friday.");
      await expect(activeDialog.locator(".decision-resolution-note-inner")).toHaveCSS(
        "opacity",
        "1",
      );
      await note.scrollIntoViewIfNeeded();
      await expect(note).toBeInViewport();
      await adminPage.screenshot({
        path: testInfo.outputPath(`decision-footer-${device}.png`),
        animations: "disabled",
      });
      await adminPage.keyboard.press("Escape");
      await expect(activeDialog).not.toBeVisible();

      await createTestPostDecision({
        post: olderPost,
        resolvedByMemberId: workspaceActors.admin.memberId,
        titleText: "Expand the rollout",
        summaryText: "The replacement decision expands to all circles.",
      });
      await olderPost.navigateTo({ page: adminPage });
      const historical = adminPage.getByRole("button", {
        name: "View decision",
        exact: true,
      });
      await expect(historical).toHaveCount(2, { timeout: 30_000 });

      if (device === "desktop") {
        const preview = adminPage.getByRole("dialog", {
          name: "Decision preview",
          exact: true,
        });
        await expect(async () => {
          await adminPage.mouse.move(0, 0);
          await historical.first().hover();
          await expect(preview).toBeVisible({ timeout: 1500 });
        }).toPass({ timeout: 10_000 });
        await expect(preview).toContainText("Ship the small rollout");
        await preview.hover();
        await expect(preview).toContainText(
          "Keep the original rollout limited to the pilot circle.",
        );
        await expect(
          preview.getByRole("button", {
            name: "Open decision: Ship the small rollout",
            exact: true,
          }),
        ).toBeVisible();
        await expect(preview).toContainText("Based on 15 replies from 2 contributors");
        await expect(preview).toContainText("Superseded");
        await expect(preview.getByText("Resolved by", { exact: false })).toHaveCount(0);
        await adminPage.screenshot({ path: testInfo.outputPath("resolution-preview.png") });
        await historical.first().focus();
        await historical.first().press("Enter");
      } else {
        await adminPage.setViewportSize({ width: 390, height: 1000 });
        await historical.first().tap();
      }

      const dialog = adminPage.getByRole("dialog", { name: "Decision", exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Ship the small rollout");
      await expect(dialog).toContainText("Superseded");
      await expect(dialog).toContainText("Keep the original rollout limited to the pilot circle.");
      await expect(dialog).not.toContainText("The replacement decision expands to all circles.");
      await expect(dialog).toHaveCSS("opacity", "1");
      await expect(dialog).toBeInViewport({ ratio: 0.999 });
      await adminPage.screenshot({
        path: testInfo.outputPath(`resolution-history-${device}.png`),
        animations: "disabled",
      });
      const currentAction = dialog.getByRole("button", {
        name: "View current decision",
        exact: true,
      });
      const historyViewport = dialog
        .getByRole("region", { name: "Decision content" })
        .locator("[data-scroll-area-viewport]");
      if (device === "phone") {
        await expect
          .poll(async () => (await historyViewport.boundingBox())?.height ?? 0)
          .toBeGreaterThan(800);
      }
      await historyViewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      await expect(currentAction).toBeInViewport();
      await expect(dialog.getByText("Based on 15 replies from 2 contributors")).toBeInViewport();
      await currentAction.click();
      await expect(dialog).toContainText("Expand the rollout");
      await expect(dialog).not.toContainText("Ship the small rollout");
      await expect(dialog.getByRole("region", { name: "Decision content" })).toBeFocused();
      await expect(dialog).not.toContainText("Superseded");
      await expect(dialog.getByRole("heading", { name: "Expand the rollout" })).toBeInViewport();
      await adminPage.screenshot({
        path: testInfo.outputPath(`resolution-current-${device}.png`),
        animations: "disabled",
      });
      await adminPage.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await historical.first().click();
      await expect(dialog).toContainText("Ship the small rollout");
      await expect(dialog).toContainText("Superseded");
      await adminPage.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await historical.last().click();
      await expect(dialog).toContainText("Expand the rollout");
      await expect(dialog).not.toContainText("Superseded");
      await adminPage.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await adminPage.screenshot({
        path: testInfo.outputPath(`resolution-row-${device}.png`),
        animations: "disabled",
      });
    });

    test("decision forms fit the viewport and use one purple action on phone", async ({
      adminPage,
      circle,
      workspaceActors,
    }, testInfo) => {
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        title: `Decision forms ${shortId()}`,
      });
      await post.navigateTo({ page: adminPage });
      await adminPage
        .getByRole("button", { name: "Resolve this conversation", exact: true })
        .click();
      const resolve = adminPage.getByRole("dialog", {
        name: "Resolve this conversation",
        exact: true,
      });
      await expect(resolve).toBeVisible();
      if (device === "phone") {
        await expect(resolve).toHaveAttribute("data-vaul-drawer", "");
        await expect(resolve.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
      } else {
        await expect(resolve).not.toHaveAttribute("data-vaul-drawer", "");
        await expect(resolve.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
      }
      const resolveAction = resolve.getByRole("button", { name: "Resolve", exact: true });
      await expect(resolveAction).toHaveCSS("background-color", "rgb(119, 58, 237)");
      const longNote = Array.from(
        { length: 16 },
        (_, index) =>
          `Clarification ${index + 1}: Keep the pilot small and report results before expanding.`,
      ).join("\n");
      await expect(resolve.locator('[contenteditable="true"]')).not.toBeVisible();
      await resolve.getByText("Optional instructions", { exact: true }).click();
      await resolve.locator('[contenteditable="true"]').fill(longNote);
      await expect(resolve.getByRole("button", { name: "Optional instructions" })).toHaveCount(0);
      await expect(resolve.locator('[contenteditable="true"] p')).toHaveText(longNote.split("\n"));
      if (device === "phone") await adminPage.setViewportSize({ width: 390, height: 460 });
      await expect(resolveAction).toBeInViewport({ ratio: 0.99 });
      const resolveBounds = await resolve.boundingBox();
      const resolveDisclosureBounds = await resolve
        .getByText("Optional instructions", { exact: true })
        .boundingBox();
      expect(resolveBounds).not.toBeNull();
      expect(resolveDisclosureBounds).not.toBeNull();
      if (resolveBounds && resolveDisclosureBounds) {
        expect(resolveDisclosureBounds.x).toBeGreaterThanOrEqual(resolveBounds.x + 8);
        expect(resolveDisclosureBounds.x + resolveDisclosureBounds.width).toBeLessThanOrEqual(
          resolveBounds.x + resolveBounds.width - 16,
        );
      }
      await adminPage.screenshot({
        path: testInfo.outputPath(`resolve-form-${device}.png`),
        animations: "disabled",
      });
      await adminPage.keyboard.press("Escape");
      await expect(resolve).not.toBeVisible();
      if (device === "phone") await adminPage.setViewportSize(PHONE_CONTEXT_OPTIONS.viewport);

      await createTestPostDecision({ post, resolvedByMemberId: workspaceActors.admin.memberId });
      await adminPage.getByRole("button", { name: "Decision actions", exact: true }).click();
      await adminPage.getByRole("menuitem", { name: "Update decision", exact: true }).click();
      const update = adminPage.getByRole(device === "phone" ? "dialog" : "alertdialog", {
        name: "Update this decision",
        exact: true,
      });
      await expect(update).toBeVisible();
      if (device === "phone") {
        await expect(update).toHaveAttribute("data-vaul-drawer", "");
        await expect(update.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
      } else {
        await expect(update.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
      }
      const updateAction = update.getByRole("button", { name: "Update decision", exact: true });
      await expect(updateAction).toHaveCSS("background-color", "rgb(119, 58, 237)");
      const editor = update.locator('[contenteditable="true"]');
      await expect(editor).not.toBeVisible();
      await update.getByText("Optional instructions", { exact: true }).click();
      await editor.fill(longNote);
      if (device === "phone") await adminPage.setViewportSize({ width: 390, height: 460 });
      await expect(updateAction).toBeInViewport({ ratio: 0.99 });
      const dialogBox = await update.boundingBox();
      const editorBox = await editor.boundingBox();
      const updateDisclosureBox = await update
        .getByText("Optional instructions", { exact: true })
        .boundingBox();
      expect(updateDisclosureBox).not.toBeNull();
      if (dialogBox && updateDisclosureBox) {
        expect(updateDisclosureBox.x).toBeGreaterThanOrEqual(dialogBox.x + 8);
        expect(updateDisclosureBox.x + updateDisclosureBox.width).toBeLessThanOrEqual(
          dialogBox.x + dialogBox.width - 16,
        );
      }
      expect(dialogBox).not.toBeNull();
      expect(editorBox).not.toBeNull();
      if (dialogBox && editorBox) {
        expect(editorBox.x).toBeGreaterThanOrEqual(dialogBox.x + 16);
        expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(
          dialogBox.x + dialogBox.width - 16,
        );
      }
      await adminPage.screenshot({
        path: testInfo.outputPath(`update-form-${device}.png`),
        animations: "disabled",
      });
      await adminPage.keyboard.press("Escape");
      await expect(update).not.toBeVisible();
    });
  });
}
