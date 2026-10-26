import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { waitForAppStartup } from "./circleSurface";
import { getTestMemberProfile } from "./db";

type SidebarSwapLayer = "app" | "settings";

const sidebarSwapLayer = (page: Page, layer: SidebarSwapLayer) =>
  page.locator(`[data-sidebar-swap-layer="${layer}"]`);

const expectSidebarSwapped = async (page: Page, entered: SidebarSwapLayer) => {
  const swap = page.locator("[data-sidebar-swap]");

  if ((await swap.count()) === 0) return;

  await expect(swap).toHaveAttribute("data-sidebar-swap-shown", entered);
  await expect(sidebarSwapLayer(page, entered)).toBeVisible();
  await expect(sidebarSwapLayer(page, entered === "app" ? "settings" : "app")).toHaveCSS(
    "content-visibility",
    "hidden",
  );
};

/** Clicks the Settings link in the sidebar and returns a function to navigate back. */
export const openSettings = async (page: Page, toPage?: string) => {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings");
  await expectSidebarSwapped(page, "settings");

  if (toPage) {
    await page.getByRole("link", { name: toPage, exact: true }).click();
  }

  return {
    closeSettings: async () => {
      await page.getByRole("button", { name: "Back to app" }).click();
      await expect(page).toHaveURL("/");
      await expectSidebarSwapped(page, "app");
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
  await page.getByLabel("First name", { exact: true }).fill(firstName);
  await page.getByLabel("Last name", { exact: true }).fill(lastName);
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
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Change your profile picture", exact: true }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(resolve(image));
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

  const settingsAvatar = page.locator("#main-content img[data-avatar-image]").first();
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
  const { closeSettings } = await openSettings(page, "Profile");
  const subtitleInput = page.getByLabel("Title", { exact: true });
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

export const waitForSettingsReady = async (page: Page) => {
  await expect(
    sidebarSwapLayer(page, "settings").getByRole("link", {
      name: "Profile",
      exact: true,
      includeHidden: true,
    }),
  ).toBeVisible({
    timeout: 30_000,
  });
  await waitForAppStartup(page);
};

const MEMBER_ROWS = "[data-member-row]";

const INVITE_ROWS = "[data-invite-row]";

const memberSearch = (page: Page) =>
  page.getByRole("searchbox", { name: /^Search (names or )?emails$/ });

/** Opens the workspace members settings page and waits for the member list to load. */
export const openWorkspaceMembers = async (page: Page) => {
  await page.goto("/settings/workspace/members", { waitUntil: "load" });
  await waitForSettingsReady(page);
  await expect(page).toHaveURL("/settings/workspace/members");

  await expect(page.getByRole("list", { name: "Members", exact: true })).toBeVisible();
  await expect(page.locator(MEMBER_ROWS).first()).toBeVisible();
};

/** Finds a member row in the workspace or circle member list by matching text. */
export const findMemberRow = (page: Page, text: string) =>
  page.locator(MEMBER_ROWS).filter({ hasText: text });

/** Opens the Pending invites filter on the workspace members page. */
export const openWorkspaceInvites = async (page: Page) => {
  await page.goto("/settings/workspace/members?filter=pending", { waitUntil: "load" });
  await waitForSettingsReady(page);
  await expect(page).toHaveURL("/settings/workspace/members?filter=pending");

  await expect(memberSearch(page)).toHaveAttribute("placeholder", "Search emails");
};

/** Finds a pending invite row by email. */
export const findInviteRow = (page: Page, email: string) =>
  page.locator(INVITE_ROWS).filter({ hasText: email });

export const inviteMembersDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Invite members" });

export const inviteEmailsField = (page: Page) =>
  inviteMembersDialog(page).getByRole("textbox", { name: "Emails", exact: true });

/** Searches the member list and waits for the search to reach the URL. */
export const filterMembers = async (page: Page, query: string) => {
  await memberSearch(page).fill(query);
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === query.trim());
  await expect(page.locator(MEMBER_ROWS).first()).toBeVisible();
};

interface SetWorkspaceMemberRoleInfo {
  page: Page;
  memberText: string;
  role: "admin" | "member";
}

/** Changes a workspace member's role through the inline role select on their row. */
export const setWorkspaceMemberRole = async ({
  page,
  memberText,
  role,
}: SetWorkspaceMemberRoleInfo) => {
  const displayRole = role.charAt(0).toUpperCase() + role.slice(1);

  await filterMembers(page, memberText);

  const row = findMemberRow(page, memberText);
  await expect(row).toHaveCount(1, { timeout: 5000 });

  const roleTrigger = row.getByRole("combobox", { name: /^Role for / });
  await roleTrigger.click();

  await page.getByRole("option", { name: displayRole }).click();

  await expect(roleTrigger).toContainText(displayRole, { timeout: 15_000 });
};

interface InviteMemberToWorkspaceInfo {
  page: Page;
  email: string;
}

/** Invites a member from the workspace members page, then finds them under Pending invites. */
export const inviteMemberToWorkspace = async ({ page, email }: InviteMemberToWorkspaceInfo) => {
  await openWorkspaceMembers(page);

  await page.getByRole("button", { name: "Invite people", exact: true }).click();
  const inviteDialog = inviteMembersDialog(page);
  await expect(inviteDialog).toBeVisible();

  await inviteEmailsField(page).fill(email);
  await page.getByRole("button", { name: "Send Invite", exact: true }).click();
  await expect(inviteDialog).not.toBeVisible();

  await openWorkspaceInvites(page);
  await expect(findInviteRow(page, email)).toBeVisible({ timeout: 30_000 });
};

interface RemoveWorkspaceMemberInfo {
  page: Page;
  memberText: string;
}
/** Removes a workspace member through the "…" menu on their row. */
export const removeWorkspaceMember = async ({ page, memberText }: RemoveWorkspaceMemberInfo) => {
  const row = findMemberRow(page, memberText);
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: /^Actions for / }).click();

  await page.getByRole("menuitem", { name: "Remove from workspace…" }).click();

  await page.getByRole("alertdialog").getByRole("button", { name: "Remove member" }).click();

  await expect(row).toHaveCount(0);
};
