import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { getTestMemberProfile } from "./db";

/** Clicks the Settings button in the sidebar and returns a function to navigate back. */
export const openSettings = async (page: Page, toPage?: string) => {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings");

  if (toPage) {
    await page.getByRole("link", { name: toPage, exact: true }).click();
  }

  return {
    closeSettings: async () => {
      await page.getByRole("button", { name: "Back to app" }).click();
      await expect(page).toHaveURL("/");
    },
  };
};

interface SetProfileNamesOptions {
  firstName: string;
  lastName: string;
  memberId: string;
  page: Page;
}

export const setProfileNames = async ({
  firstName,
  lastName,
  memberId,
  page,
}: SetProfileNamesOptions) => {
  const { closeSettings } = await openSettings(page);
  await page.getByLabel("First Name").fill(firstName);
  await page.getByLabel("Last Name").fill(lastName);
  await expect
    .poll(() => getTestMemberProfile(memberId), { timeout: 15_000 })
    .toMatchObject({ user: { firstName, lastName } });
  await closeSettings();
  await expect(
    page.locator("[data-sidebar='footer'] p.text-sm.font-medium", {
      hasText: `${firstName} ${lastName}`,
    }),
  ).toBeVisible();
};

interface SetProfileImageOptions {
  image: string;
  memberId: string;
  page: Page;
}

export const setProfileImage = async ({ image, memberId, page }: SetProfileImageOptions) => {
  const startingProfile = await getTestMemberProfile(memberId);
  const userAvatar = page.locator("[data-sidebar='footer'] img[data-avatar-image]");
  const startingSrc = (await userAvatar.count()) > 0 ? await userAvatar.getAttribute("src") : null;

  const { closeSettings } = await openSettings(page, "Profile");
  const fileInput = page.locator('input[type="file"][accept="image/*"]');
  await fileInput.setInputFiles(resolve(image));
  const cropButton = page.getByRole("button", { name: "Crop" });
  await expect(cropButton).toBeVisible();
  const imageUpdate = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname === "/member/me/image",
  );
  await cropButton.click();
  await expect(cropButton).toBeHidden();
  expect((await imageUpdate).ok()).toBe(true);
  await expect
    .poll(() => getTestMemberProfile(memberId))
    .not.toMatchObject({
      user: { image: startingProfile.user.image },
    });

  const settingsAvatar = page.locator("img[data-avatar-image]").first();
  await expect(settingsAvatar).toHaveAttribute("src", /.+/);
  const settingsSrc = await settingsAvatar.getAttribute("src");
  expect(settingsSrc).not.toBe(startingSrc);

  await closeSettings();
  await expect(userAvatar).toHaveAttribute("src", /.+/);
  await expect.poll(async () => userAvatar.getAttribute("src")).not.toBe(startingSrc);
};

interface SetSubtitleOptions {
  memberId: string;
  page: Page;
  subtitle: string;
}

export const setSubTitle = async ({ memberId, page, subtitle }: SetSubtitleOptions) => {
  const { closeSettings } = await openSettings(page, "Workspace Profile");
  const subtitleInput = page.getByLabel("Subtitle");
  const previousSubtitle = await subtitleInput.inputValue();
  await subtitleInput.fill(subtitle);
  await expect
    .poll(() => getTestMemberProfile(memberId), { timeout: 15_000 })
    .toMatchObject({ subtitle });
  await closeSettings();

  const sidebarSubtitle = page.locator("[data-sidebar='footer'] p.text-xs.text-muted-foreground");

  if (subtitle) {
    await expect(sidebarSubtitle.filter({ hasText: subtitle })).toBeVisible();
  } else {
    await expect(sidebarSubtitle.filter({ hasText: previousSubtitle })).not.toBeVisible();
  }
};

/** Opens the workspace members settings page and waits for the table to load. */
export const openWorkspaceMembers = async (page: Page) => {
  await page.goto("/settings/workspace/members", { waitUntil: "load" });
  await expect(page).toHaveURL("/settings/workspace/members");

  await expect(page.getByText("Fetching members...")).not.toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();

  return {
    closeSettings: async () => {
      await page.getByRole("button", { name: "Back to app" }).click();
      await expect(page).toHaveURL("/");
    },
  };
};

/** Finds a member row in the workspace members table by matching text. */
export const findMemberRow = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text });

/** Opens the workspace invites settings page and waits for the table to load. */
export const openWorkspaceInvites = async (page: Page) => {
  await page.goto("/settings/workspace/invites", { waitUntil: "load" });
  await expect(page).toHaveURL("/settings/workspace/invites");

  await expect(page.getByText("Fetching invites...")).not.toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();

  return {
    closeSettings: async () => {
      await page.getByRole("button", { name: "Back to app" }).click();
      await expect(page).toHaveURL("/");
    },
  };
};

/** Finds an invitation row in the workspace invites table by email. */
export const findInviteRow = (page: Page, email: string) =>
  page.getByRole("row").filter({ hasText: email });

/** Filters the members table by typing into the search input. */
export const filterMembers = async (page: Page, query: string) => {
  const searchInput = page.getByPlaceholder("Filter emails...");
  await searchInput.fill(query);
  await expect(page.getByRole("table").locator("tbody tr").first()).toBeVisible();
};

interface SetWorkspaceMemberRoleInfo {
  page: Page;
  memberText: string;
  role: "admin" | "member";
}

/** Changes a workspace member's role via the role select dropdown in the members table. */
export const setWorkspaceMemberRole = async ({
  page,
  memberText,
  role,
}: SetWorkspaceMemberRoleInfo) => {
  const displayRole = role.charAt(0).toUpperCase() + role.slice(1);

  await filterMembers(page, memberText);

  const row = findMemberRow(page, memberText);
  await expect(row).toBeVisible();

  // Wait for the debounced search (200ms) to fully settle before opening the dropdown —
  // the unique email filter should reduce the table to a single row
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(1, { timeout: 5000 });

  const roleCell = row.getByRole("cell").nth(2);
  await roleCell.locator("button").first().click();

  await page.getByRole("option", { name: displayRole }).click();

  await expect(roleCell.locator("button").first()).toContainText(displayRole, { timeout: 15_000 });
};

interface InviteMemberToWorkspaceInfo {
  page: Page;
  email: string;
}

/** Invites a member to the workspace via the invite popover in the members table.
 *  Assumes the members page is already open (call `openWorkspaceMembers` first). */
export const inviteMemberToWorkspace = async ({ page, email }: InviteMemberToWorkspaceInfo) => {
  await openWorkspaceMembers(page);

  await page.getByRole("button", { name: "Invite member" }).click();
  const inviteDialog = page.getByRole("dialog", { name: "Invite members" });
  await expect(inviteDialog).toBeVisible();

  await page.getByLabel("Emails").fill(email);
  await page.getByRole("button", { name: "Send Invite", exact: true }).click();
  await expect(inviteDialog).not.toBeVisible();

  await page.getByRole("link", { name: /Invites/ }).click();
  await expect(page.getByText("Fetching invites...")).not.toBeVisible();
  await expect(findInviteRow(page, email)).toBeVisible();
};

interface RemoveWorkspaceMemberInfo {
  page: Page;
  memberText: string;
}
/** Removes a workspace member via the actions dropdown in the members table. */
export const removeWorkspaceMember = async ({ page, memberText }: RemoveWorkspaceMemberInfo) => {
  const row = findMemberRow(page, memberText);
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Open menu" }).click();

  await page.getByText("Remove member").click();

  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();

  await expect(row).not.toBeVisible();
};
