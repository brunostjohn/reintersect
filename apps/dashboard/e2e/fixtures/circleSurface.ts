import { expect, type Locator, type Page } from "@playwright/test";

export const E2E_CIRCLE_CHAT_MARKER = "__REINTERSECT_E2E_CIRCLE_CHAT__";

export type CircleSurface = "chat" | "posts";

export type CircleChatView = "chat" | "conversations" | "board" | "table" | "files";

const STARTUP_TIMEOUT_MS = 30_000;

export const circleChatOnIn = (page: Page) =>
  page.evaluate((marker) => Reflect.get(window, marker) !== false, E2E_CIRCLE_CHAT_MARKER);

interface CircleSurfaceInOptions {
  page: Page;
  chatCircle: boolean;
}

export const circleSurfaceIn = async ({
  page,
  chatCircle,
}: CircleSurfaceInOptions): Promise<CircleSurface> =>
  chatCircle && (await circleChatOnIn(page)) ? "chat" : "posts";

export const circleChatShell = (page: Page, view: CircleChatView) =>
  page.locator(`[data-circle-chat-shell="${view}"]`);

export const circleTopbar = (page: Page) => page.locator("[data-circle-topbar]");

export const circleHeader = (page: Page, surface: CircleSurface) =>
  surface === "chat" ? circleTopbar(page) : page.locator("#team-wrapper");

export const waitForAppStartup = async (page: Page) => {
  await expect(page.getByTestId("app-startup")).toHaveCount(0, { timeout: STARTUP_TIMEOUT_MS });
};

interface ExpectPostsSurfaceOptions {
  page: Page;
  postsOnly: Locator;
  action: string;
}

export const expectPostsSurface = async ({
  page,
  postsOnly,
  action,
}: ExpectPostsSurfaceOptions) => {
  const chatShell = page.locator("[data-circle-chat-shell]");

  await expect(postsOnly.or(chatShell).first()).toBeVisible({ timeout: STARTUP_TIMEOUT_MS });

  if (await chatShell.isVisible()) {
    throw new Error(
      `${new URL(page.url()).pathname} shows circle chat; ${action} needs a circle created with kind: "posts"`,
    );
  }

  return postsOnly;
};

interface ExpectCircleHeaderOptions {
  page: Page;
  chatCircle: boolean;
}

export const expectCircleHeader = async ({ page, chatCircle }: ExpectCircleHeaderOptions) => {
  const header = circleHeader(page, await circleSurfaceIn({ page, chatCircle }));

  await expect(header).toBeVisible({ timeout: STARTUP_TIMEOUT_MS });

  return header;
};

interface ExpectCircleOpenOptions {
  page: Page;
  name: string;
  chatCircle: boolean;
}

export const expectCircleOpen = async ({ page, name, chatCircle }: ExpectCircleOpenOptions) => {
  const surface = await circleSurfaceIn({ page, chatCircle });

  if (surface === "chat") {
    await expect(circleChatShell(page, "chat")).toBeVisible({ timeout: STARTUP_TIMEOUT_MS });
  }

  await expect(circleHeader(page, surface).getByText(name, { exact: true })).toBeVisible({
    timeout: STARTUP_TIMEOUT_MS,
  });

  return surface;
};

export const conversationPane = (page: Page, postId: string) =>
  page.locator(`[data-circle-pane="${postId}"]`);

interface ExpectConversationOpenOptions {
  page: Page;
  postId: string;
  title: string;
  chatCircle: boolean;
}

export const expectConversationOpen = async ({
  page,
  postId,
  title,
  chatCircle,
}: ExpectConversationOpenOptions) => {
  const surface = await circleSurfaceIn({ page, chatCircle });
  const opened =
    surface === "chat"
      ? page.getByRole("region", { name: title }).and(conversationPane(page, postId))
      : page.getByTestId("postTitle").getByText(title);

  await expect(opened).toBeVisible({ timeout: STARTUP_TIMEOUT_MS });

  return surface;
};
