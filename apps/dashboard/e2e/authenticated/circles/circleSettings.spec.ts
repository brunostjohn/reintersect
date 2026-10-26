import { expect } from "@playwright/test";
import { createCircle, findMemberRow, shortId, test } from "$e2e/fixtures";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";

const COLD_CONTEXT_STARTUP = { timeout: 30_000 };

test.describe("Circle settings routes", () => {
  for (const external of [false, true]) {
    test(`normal members can read the directory (external: ${external})`, async ({
      userPage: page,
      workspaceActors,
    }) => {
      const circle = await createCircle({
        external,
        members: [{ memberId: workspaceActors.user.memberId }],
        organizationId: workspaceActors.workspace.id,
        ownerMemberId: workspaceActors.admin.memberId,
      });

      try {
        await circle.navigateToSettings({ page, section: "members" });
        await expect(page.getByRole("list", { name: "Members", exact: true })).toContainText(
          workspaceActors.admin.name,
        );
        await expect(page.getByRole("button", { name: "Add members", exact: true })).toHaveCount(0);
        await expect(page.getByRole("combobox", { name: /Role for/ })).toHaveCount(0);

        await page.setViewportSize({ width: 390, height: 844 });
        await page
          .getByRole("button", {
            name: `View member details for ${workspaceActors.admin.name}`,
          })
          .click();
        const drawer = page.getByRole("dialog");
        await expect(drawer).toBeVisible();
        await expect(drawer.getByRole("combobox", { name: "Role", exact: true })).toHaveCount(0);
        await expect(drawer.getByRole("button", { name: "Remove from circle…" })).toHaveCount(0);
      } finally {
        await circle.deleteCircle();
      }
    });
  }

  test("owner can navigate through circle settings and return to the circle", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminPage.goto(circle.url, { waitUntil: "load" });
    await adminPage.getByRole("button", { name: "More circle actions" }).click();
    await expect(adminPage.getByRole("menuitem", { name: "Add members" })).toBeVisible();
    await adminPage.getByRole("menuitem", { name: "Circle settings" }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}`);

    const circleSettingsNavigation = adminPage.getByRole("navigation", {
      name: `${circle.name} settings`,
    });
    await expect(adminPage.getByRole("link", { name: "View circle" })).toBeVisible();
    await expect(circleSettingsNavigation.getByRole("link", { name: "General" })).toBeVisible();
    await expect(circleSettingsNavigation.getByRole("link", { name: "Access" })).toBeVisible();
    await expect(circleSettingsNavigation.getByRole("link", { name: /Members/ })).toBeVisible();
    await expect(adminPage.getByRole("heading", { name: "Danger zone" })).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "Leave circle…" })).toBeVisible();
    const deleteCircleButton = adminPage.getByRole("button", { name: "Delete circle…" });
    await expect(deleteCircleButton).toBeVisible();
    await deleteCircleButton.click();

    const deleteCircleConfirmButton = adminPage.getByRole("button", {
      name: `Delete ${circle.name}`,
    });
    const circleNameConfirmation = adminPage.getByLabel("Circle name");
    await expect(deleteCircleConfirmButton).toBeDisabled();
    await circleNameConfirmation.fill("Not the circle name");
    await expect(deleteCircleConfirmButton).toBeDisabled();
    await circleNameConfirmation.fill(circle.name);
    await expect(deleteCircleConfirmButton).toBeEnabled();
    await adminPage.getByRole("button", { name: "Cancel" }).click();

    await deleteCircleButton.click();
    await expect(circleNameConfirmation).toBeEmpty();
    await expect(deleteCircleConfirmButton).toBeDisabled();
    await adminPage.getByRole("button", { name: "Cancel" }).click();

    await circleSettingsNavigation.getByRole("link", { name: "General" }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}/general`);
    const desktopViewport = adminPage.viewportSize();
    if (!desktopViewport) throw new Error("Expected the settings page to have a viewport");

    await adminPage.setViewportSize({ width: 900, height: 900 });
    const circleSettingsBackButton = adminPage.getByRole("button", {
      name: "Back to circle settings",
    });
    await expect(circleSettingsBackButton).toHaveCount(1);
    await expect(circleSettingsBackButton).toContainText(circle.name);
    await circleSettingsBackButton.click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}`);
    await adminPage.setViewportSize(desktopViewport);

    await circleSettingsNavigation.getByRole("link", { name: "Access" }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}/access`);
    await expect(adminPage.getByRole("heading", { name: "Access" })).toBeVisible();
    await adminPage.getByRole("button", { name: "Back to circle settings" }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}`);

    await adminPage.getByRole("button", { name: "Back to app" }).click();
    await expect(adminPage).toHaveURL(circle.url);

    await adminPage.goto(`${circle.url}?edit=true&editPage=members`, { waitUntil: "load" });
    await expect(adminPage).toHaveURL(`${circle.url}?edit=true&editPage=members`);
    await expect(adminPage.getByRole("dialog", { name: `${circle.name} Settings` })).toHaveCount(0);

    await circle.deleteCircle();
  });

  test("circle settings sidebar matches complete slug segments", async ({
    adminPage,
    workspaceActors,
  }) => {
    const slugPrefix = `e2e-settings-${shortId()}`;
    const prefixCircle = await createCircle({
      name: `Prefix circle ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      slug: slugPrefix,
    });
    const extendedCircle = await createCircle({
      name: `Extended circle ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      slug: `${slugPrefix}-team`,
      visibility: "public",
    });

    await adminPage.goto(`/settings/circle/${extendedCircle.slug}/general`, { waitUntil: "load" });

    const prefixLink = adminPage.getByRole("link", { name: prefixCircle.name });
    const extendedLink = adminPage.getByRole("link", { name: extendedCircle.name, exact: true });
    await expect(prefixLink).toHaveAttribute("data-active", "false");
    await expect(extendedLink).toHaveAttribute("data-active", "true");
    await expect(prefixLink.locator('[aria-label="Private circle"]')).toBeVisible();
    await expect(extendedLink.locator('[aria-label="Private circle"]')).toHaveCount(0);

    await extendedCircle.deleteCircle();
    await prefixCircle.deleteCircle();
  });

  test("phone settings expose managed circles and member details in a drawer", async ({
    adminContext,
    adminPage,
    browser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminContext.grantPermissions(["clipboard-read", "clipboard-write"]);
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto("/settings", { waitUntil: "load" });

    await expect(adminPage.getByRole("heading", { name: "Your circles" })).toBeVisible();
    await adminPage.getByRole("link", { name: circle.name }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}`);

    const circleSettingsNavigation = adminPage.getByRole("navigation", {
      name: `${circle.name} settings`,
    });
    await circleSettingsNavigation.getByRole("link", { name: /Members/ }).click();
    await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}/members`);
    const mobileCircleSettingsBackButton = adminPage.getByRole("button", {
      name: "Back to circle settings",
    });
    await expect(mobileCircleSettingsBackButton).toContainText(circle.emoji);
    await expect(mobileCircleSettingsBackButton).toContainText(circle.name);
    await expect(adminPage.getByRole("table")).toHaveCount(0);

    const addMembersButton = adminPage.getByRole("button", { name: "Add members" });
    await expect(addMembersButton).toBeEnabled();
    await addMembersButton.click();
    const addMembersDialog = adminPage.getByRole("dialog", { name: /Add people to/i });
    await expect(addMembersDialog).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(addMembersDialog).not.toBeVisible();

    await adminPage
      .getByRole("button", { name: `View member details for ${workspaceActors.user.name}` })
      .click();
    const memberDrawer = adminPage.getByRole("dialog");
    const { email } = workspaceActors.user;
    const copyEmailButton = memberDrawer.getByRole("button", { name: `Copy ${email}` });
    await expect(memberDrawer.getByText(workspaceActors.user.subtitle)).toBeVisible();
    await expect(copyEmailButton.getByText(email, { exact: true })).toBeVisible();
    await expect(copyEmailButton.locator(".lucide-copy")).toBeVisible();

    const emailBounds = await copyEmailButton.getByText(email, { exact: true }).boundingBox();
    const copyIconBounds = await copyEmailButton.locator(".lucide-copy").boundingBox();
    expect(emailBounds).not.toBeNull();
    expect(copyIconBounds).not.toBeNull();
    if (!(emailBounds && copyIconBounds)) throw new Error("Email copy control is not visible");
    expect(copyIconBounds.x - (emailBounds.x + emailBounds.width)).toBeLessThan(12);

    await copyEmailButton.click();
    await expect(copyEmailButton.locator(".lucide-check")).toBeVisible();
    await expect(copyEmailButton.getByText("Copied", { exact: true })).toHaveCount(1);
    expect(await adminPage.evaluate(() => navigator.clipboard.readText())).toBe(email);
    await expect(memberDrawer.getByRole("combobox", { name: "Role", exact: true })).toContainText(
      "Member",
    );
    await expect(memberDrawer.getByRole("button", { name: "Remove from circle…" })).toBeVisible();

    const hasHorizontalOverflow = await adminPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    const touchContext = await browser.newContext({
      baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
      hasTouch: true,
      storageState: workspaceActors.adminStorageState,
      viewport: { width: 390, height: 600 },
    });
    const touchPage = await touchContext.newPage();

    try {
      await touchPage.goto(`/settings/circle/${circle.slug}`, { waitUntil: "load" });
      await waitForAppStartup(touchPage);
      await expect(touchPage.getByRole("heading", { name: circle.name, exact: true })).toBeVisible(
        COLD_CONTEXT_STARTUP,
      );
      await expect(touchPage.getByRole("heading", { name: "Danger zone" })).toBeVisible();

      const mainContent = touchPage.locator("#main-content");
      const mobileTopbar = mainContent.locator("xpath=preceding-sibling::div[1]");
      await expect(mainContent).toHaveCSS("padding-top", "56px");
      await expect(mobileTopbar).toHaveCSS("opacity", "1");

      await mainContent.evaluate((element) => element.scrollTo(0, 96));
      await expect
        .poll(() => mainContent.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(40);
      await expect(mobileTopbar).toHaveCSS("opacity", "1");
      await expect(mainContent).toHaveCSS("padding-top", "56px");
    } finally {
      await touchContext.close();
    }

    await circle.deleteCircle();
  });

  test("phone add-members input avoids iOS zoom and stays inside the keyboard frame", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });
    await adminPage.getByRole("button", { name: "Add members" }).click();

    const searchInput = adminPage
      .getByRole("dialog", { name: /Add people to/i })
      .getByPlaceholder("Search for a teammate...");
    const drawer = adminPage.locator("[data-vaul-drawer]");
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveCSS("font-size", "16px");
    await searchInput.focus();
    await expect(searchInput).toBeFocused();

    const layoutViewportHeight = await adminPage.evaluate(() => window.innerHeight);
    await adminPage.evaluate(() => {
      if (!window.visualViewport) throw new Error("Visual Viewport API is unavailable");
      Object.defineProperty(window.visualViewport, "height", {
        configurable: true,
        value: window.innerHeight - 300,
      });
      window.visualViewport.dispatchEvent(new Event("resize"));
    });
    await expect
      .poll(() => drawer.evaluate((element) => Math.round(element.getBoundingClientRect().bottom)))
      .toBe(layoutViewportHeight - 300);
    await expect(searchInput).toBeFocused();

    await circle.deleteCircle();
  });

  test("member emails copy from the table with inline feedback", async ({
    adminContext,
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await adminContext.grantPermissions(["clipboard-read", "clipboard-write"]);

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

    const { email, name } = workspaceActors.user;
    const row = findMemberRow(adminPage, email);
    await row.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
    await adminPage.getByRole("menuitem", { name: "Copy email", exact: true }).click();

    await expect(row.getByRole("status")).toHaveText("Copied");
    expect(await adminPage.evaluate(() => navigator.clipboard.readText())).toBe(email);
    await expect(adminPage.getByText("Email copied to clipboard")).toHaveCount(0);

    await circle.deleteCircle();
  });
});
