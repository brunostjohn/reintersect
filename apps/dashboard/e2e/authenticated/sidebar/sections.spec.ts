import { expect, type Locator, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  test,
  waitForCircleSidebar,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";

const sectionTrigger = (page: Page, sectionTestId: string, label: string) =>
  page.getByTestId(sectionTestId).getByRole("button", { name: label });

const circleRow = (page: Page, sectionTestId: string, circleName: string) =>
  page.getByTestId(sectionTestId).getByTestId("circleButton").filter({ hasText: circleName });

const chooseFromRowMenu = async (page: Page, row: Locator, itemName: string) => {
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: itemName, exact: true }).click();
  await awaitServerMutations(page);
};

test.describe("collapsible sidebar sections", () => {
  test("collapsing the circles section hides its rows and survives a reload", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await waitForCircleSidebarItem(adminPage, circle.name);

    const trigger = sectionTrigger(adminPage, "circlesSidebar", "Circles");
    const row = circleRow(adminPage, "circlesSidebar", circle.name);

    await expect(trigger).toHaveAttribute("data-state", "open");

    await trigger.click();
    await expect(trigger).toHaveAttribute("data-state", "closed");
    await expect(row).not.toBeVisible();

    await adminPage.reload({ waitUntil: "load" });
    await waitForCircleSidebar(adminPage);

    await expect(trigger).toHaveAttribute("data-state", "closed");
    await expect(row).not.toBeVisible();

    await trigger.click();
    await expect(trigger).toHaveAttribute("data-state", "open");
    await expect(row).toBeVisible();

    await circle.deleteCircle();
  });

  test("sections collapse independently", async ({ adminPage, workspaceActors }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await waitForCircleSidebarItem(adminPage, circle.name);

    const peopleTrigger = sectionTrigger(adminPage, "peopleSidebar", "People");
    const agentsTrigger = sectionTrigger(adminPage, "agentsSidebar", "Agents");
    const person = adminPage
      .getByTestId("peopleSidebar")
      .getByTestId("personButton")
      .filter({ hasText: workspaceActors.user.name });

    await expect(person).toBeVisible();
    await expect(agentsTrigger).toHaveAttribute("data-state", "open");

    await peopleTrigger.click();
    await expect(peopleTrigger).toHaveAttribute("data-state", "closed");
    await expect(person).not.toBeVisible();

    await expect(circleRow(adminPage, "circlesSidebar", circle.name)).toBeVisible();
    await expect(agentsTrigger).toHaveAttribute("data-state", "open");

    await peopleTrigger.click();
    await expect(peopleTrigger).toHaveAttribute("data-state", "open");
    await expect(person).toBeVisible();

    await circle.deleteCircle();
  });

  test("the favorites section collapses like the others", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await waitForCircleSidebarItem(adminPage, circle.name);

    const row = circleRow(adminPage, "circlesSidebar", circle.name);
    await chooseFromRowMenu(adminPage, row, "Add to favorites");

    const favouritesTrigger = sectionTrigger(adminPage, "favouritesSidebar", "Favorites");
    const favouriteRow = circleRow(adminPage, "favouritesSidebar", circle.name);

    await expect(favouritesTrigger).toBeVisible();
    await expect(favouriteRow).toBeVisible();

    await favouritesTrigger.click();
    await expect(favouritesTrigger).toHaveAttribute("data-state", "closed");
    await expect(favouriteRow).not.toBeVisible();

    await favouritesTrigger.click();
    await expect(favouritesTrigger).toHaveAttribute("data-state", "open");
    await expect(favouriteRow).toBeVisible();

    await chooseFromRowMenu(adminPage, row, "Remove from favorites");
    await expect(adminPage.getByTestId("favouritesSidebar")).toBeHidden();

    await circle.deleteCircle();
  });
});
