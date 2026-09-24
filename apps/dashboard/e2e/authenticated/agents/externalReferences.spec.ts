import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  connectFixtureModelAuth,
  countConversationEvents,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendMessageButton,
} from "./helpers";

const test = agentTest;
const ISSUE_URL = "https://linear.app/example/issue/DEMO-123/fixture-issue#comment-fixture";
const ISSUE = {
  provider: "linear",
  identifier: "DEMO-123",
  url: ISSUE_URL,
  title: "Fixture issue for recovery",
  description: "Keep the draft and recover without losing the issue reference.",
  status: "In progress",
  statusType: "started",
  statusColor: "#e2b53e",
  assignee: "Fixture teammate",
  priority: "High",
  priorityValue: 2,
  project: null,
  teamName: "Fixture team",
  updatedAt: null,
} satisfies ExternalReferenceDetails;

interface LinearFixtureRequest {
  id: string;
  tag: "SearchLinearIssues" | "ResolveExternalReference";
  payload: { filter?: string; cursor?: string };
}

type LinearFixtureResponse =
  | {
      value:
        | ExternalReferenceDetails
        | { issues: ExternalReferenceDetails[]; nextCursor: string | null };
    }
  | {
      error: {
        _tag: "LinearAccountWorkspaceMismatch" | "ExternalReferenceRateLimited";
        message: string;
        retryAt?: number;
      };
    };

const mockLinearRequests = (
  page: Page,
  response: (request: LinearFixtureRequest) => LinearFixtureResponse,
) =>
  page.route("**/rpc/integrations", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const request = JSON.parse(firstLine) as LinearFixtureRequest;
    if (request.tag !== "SearchLinearIssues" && request.tag !== "ResolveExternalReference") {
      await route.fallback();
      return;
    }

    const result = response(request);
    await route.fulfill({
      contentType: "application/ndjson",
      body: `${JSON.stringify({
        _tag: "Exit",
        requestId: request.id,
        exit:
          "error" in result
            ? { _tag: "Failure", cause: { _tag: "Fail", error: result.error } }
            : { _tag: "Success", value: result.value },
      })}\n`,
    });
  });

const searchMenu = (page: Page) => page.getByRole("menu", { name: "Linear issues" });
const issueLink = (root: Page | Locator) =>
  root.getByRole("link", { name: "Linear issue: DEMO-123", exact: true });
const issueChip = (input: Locator) =>
  input.getByRole("button", { name: "Linear issue: DEMO-123", exact: true });

const pasteIssue = (input: Locator) =>
  input.evaluate((element, url) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", url);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    element.dispatchEvent(event);
  }, ISSUE_URL);

test.describe("Linear references in agent chats", () => {
  test("truncates long reference titles inside the composer", async ({ adminPage }, testInfo) => {
    const title =
      "Activity redesign 14: remove legacy notifications and preserve every conversation update";
    await mockLinearRequests(adminPage, () => ({
      value: { issues: [{ ...ISSUE, title }], nextCursor: null },
    }));
    const input = await openAgentComposer(adminPage);
    await input.click();
    await input.pressSequentially("/linear DEMO-123");
    await searchMenu(adminPage)
      .getByRole("menuitem", { name: new RegExp(title) })
      .click();
    const chip = input.getByRole("button", {
      name: `Linear issue: DEMO-123, ${title}`,
      exact: true,
    });

    for (const width of [320, 390, 1280]) {
      await adminPage.setViewportSize({ width, height: 800 });
      await expect(chip).toBeVisible();
      await expect
        .poll(() =>
          chip.evaluate((element) => {
            const editor = element.closest('[contenteditable="true"]');
            const label = element.lastElementChild;
            if (!(editor && label)) return false;
            const chipBounds = element.getBoundingClientRect();
            const editorBounds = editor.getBoundingClientRect();
            return (
              chipBounds.right <= editorBounds.right + 1 &&
              chipBounds.left >= editorBounds.left - 1 &&
              label.scrollWidth > label.clientWidth &&
              getComputedStyle(label).textOverflow === "ellipsis"
            );
          }),
        )
        .toBe(true);
      await adminPage.screenshot({ path: testInfo.outputPath(`reference-${width}.png`) });
    }
  });

  test("explains a mismatched personal workspace and opens recovery without losing the draft", async ({
    adminPage,
  }, testInfo) => {
    await mockLinearRequests(adminPage, ({ payload }) =>
      payload.filter === "assigned"
        ? {
            error: {
              _tag: "LinearAccountWorkspaceMismatch",
              message: "Reconnect the matching account",
            },
          }
        : { value: { issues: [], nextCursor: null } },
    );
    const input = await openAgentComposer(adminPage);
    await input.click();
    await input.pressSequentially("/linear DEMO-123");

    const menu = searchMenu(adminPage);
    await menu.getByRole("menuitemradio", { name: "Assigned to me" }).click();
    await expect(
      menu.getByText("Connect the matching Linear account", { exact: true }),
    ).toBeVisible();
    await expect(menu).toContainText("Your Linear account doesn’t match");
    const reconnect = menu.getByRole("menuitem", { name: /Connect account/ });
    await expect(reconnect).toHaveAttribute("href", "/settings/agents/connectors");
    await expect(reconnect).toHaveAttribute("target", "_blank");
    await expect(input).toContainText("/linear DEMO-123");
    await adminPage.screenshot({ path: testInfo.outputPath("linear-account-recovery.png") });

    const popup = adminPage.waitForEvent("popup");
    await reconnect.click();
    const settings = await popup;
    await expect(settings).toHaveURL(/\/settings\/agents\/connectors$/);
    await settings.close();
    await expect(adminPage).toHaveURL("/agents");
    await expect(input).toContainText("/linear DEMO-123");
  });

  test("recovers search from a cooldown without losing the draft", async ({
    adminPage,
  }, testInfo) => {
    const state = { rateLimited: false, retryAt: 0 };
    await mockLinearRequests(adminPage, () => {
      if (state.rateLimited)
        return {
          error: {
            _tag: "ExternalReferenceRateLimited",
            message: "Linear request limit reached",
            retryAt: state.retryAt,
          },
        };
      return {
        value: {
          issues: [ISSUE],
          nextCursor: null,
        },
      };
    });
    const input = await openAgentComposer(adminPage);
    await input.click();
    await input.pressSequentially("/linear DEMO");
    const menu = searchMenu(adminPage);
    await expect(menu.getByRole("menuitem", { name: /Fixture issue for recovery/ })).toBeVisible();

    const pausedAt = new Date(Date.now() + 1000);
    await adminPage.clock.install();
    await adminPage.clock.pauseAt(pausedAt);
    try {
      state.retryAt = pausedAt.getTime() + 10_000;
      state.rateLimited = true;
      await menu.getByRole("menuitemradio", { name: "Recently active", exact: true }).click();
      const retry = menu.getByRole("menuitem", { name: "Try again", exact: true });
      await expect(retry).toBeDisabled();
      await expect(menu.getByText("Try again in 10 seconds.", { exact: true })).toBeVisible();
      await adminPage.screenshot({ path: testInfo.outputPath("linear-search-cooldown.png") });

      await adminPage.clock.runFor(10_000);
      await expect(menu.getByText("You can try again now.", { exact: true })).toBeVisible();
      await expect(retry).toBeEnabled();
      state.rateLimited = false;
      await retry.click();
      await expect(
        menu.getByRole("menuitem", { name: /Fixture issue for recovery/ }),
      ).toBeVisible();
      await expect(input).toContainText("/linear DEMO");
    } finally {
      await adminPage.clock.resume();
    }
  });

  test("offers recovery and cycles filters with Tab while preserving composer focus", async ({
    adminPage,
  }) => {
    const input = await openAgentComposer(adminPage);
    await waitForCircleSidebar(adminPage);
    await input.click();
    await input.pressSequentially("/linear DEMO-123");

    const menu = searchMenu(adminPage);
    await expect(menu.getByText("Search is unavailable", { exact: true })).toBeVisible();
    const reconnect = menu.getByRole("menuitem", { name: /Connect Linear/ });
    await expect(reconnect).toBeVisible({ timeout: 30_000 });
    await expect(reconnect).toHaveAttribute("href", "/settings/workspace/integrations");
    await expect(reconnect).toHaveAttribute("target", "_blank");
    await input.press("Tab");
    await expect(menu.getByRole("menuitemradio", { name: "Assigned to me" })).toBeChecked();
    await expect(menu.getByText("Connect your Linear account", { exact: true })).toBeVisible();
    await expect(input).toContainText("/linear DEMO-123");
    await input.press("Tab");
    await expect(menu.getByRole("menuitemradio", { name: "Recently active" })).toBeChecked();
    await expect(input).toBeFocused();
    await input.press("Tab");
    await expect(menu.getByRole("menuitemradio", { name: "All issues" })).toBeChecked();
    await input.press("Shift+Tab");
    await expect(menu.getByRole("menuitemradio", { name: "Recently active" })).toBeChecked();
    await expect(input).toBeFocused();
    await expect(menu).not.toContainText("↑↓");
    await expect(menu.getByRole("menuitem", { name: "Load more issues" })).toHaveCount(0);
    await input.press("Escape");
    await expect(menu).not.toBeVisible();
    await expect(input).toBeFocused();
    await expect(input).toContainText("/linear DEMO-123");
  });

  test("does not offer workspace settings to a non-admin", async ({
    userPage,
    workspaceActors,
  }) => {
    await connectFixtureModelAuth({ userId: workspaceActors.user.userId });
    const input = await openAgentComposer(userPage);
    await input.click();
    await input.pressSequentially("/linear");

    const menu = searchMenu(userPage);
    await expect(
      menu.getByText("Ask a workspace admin to connect or reconnect Linear."),
    ).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Connect Linear/ })).toHaveCount(0);
    await input.press("Escape");
    await expect(menu).not.toBeVisible();
    await expect(input).toContainText("/linear");
  });

  test("tabs into issue recovery and returns focus to the chip with Escape", async ({
    adminPage,
    browserName,
  }) => {
    const tabKey = browserName === "webkit" ? "Alt+Tab" : "Tab";
    const input = await openAgentComposer(adminPage);
    await waitForCircleSidebar(adminPage);
    await input.click();
    await pasteIssue(input);
    const chip = issueChip(input);
    await expect(chip).toBeVisible();
    await expect(input).toBeFocused();

    await adminPage.keyboard.press(tabKey);
    await expect(chip).toBeFocused();
    const preview = adminPage.getByRole("dialog", { name: "DEMO-123 issue details" });
    const reconnect = preview.getByRole("link", { name: /Connect or reconnect Linear/ });
    await expect(reconnect).toBeVisible();
    await adminPage.keyboard.press(tabKey);
    await expect(reconnect).toBeFocused();
    await adminPage.keyboard.press(`Shift+${tabKey}`);
    await expect(chip).toBeFocused();
    await expect(preview).toBeVisible();
    await adminPage.keyboard.press(tabKey);
    await expect(reconnect).toBeFocused();
    await adminPage.keyboard.press(tabKey);
    await expect(preview.getByRole("link", { name: "Open in Linear" })).toBeFocused();

    await adminPage.keyboard.press(tabKey);
    await expect(preview).not.toBeVisible();
    await expect(
      adminPage.getByRole("button", { name: "Add attachment", exact: true }),
    ).toBeFocused();
    await adminPage.keyboard.press(`Shift+${tabKey}`);
    await expect(chip).toBeFocused();
    await expect(reconnect).toBeVisible();
    await adminPage.keyboard.press(tabKey);
    await expect(reconnect).toBeFocused();
    await adminPage.keyboard.press(tabKey);
    await expect(preview.getByRole("link", { name: "Open in Linear" })).toBeFocused();

    await adminPage.keyboard.press("Escape");
    await expect(preview).not.toBeVisible();
    await expect(chip).toBeFocused();
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expect(chip).toHaveAttribute("data-url", ISSUE_URL);

    for (const activationKey of ["Enter", "Space"]) {
      await adminPage.keyboard.press(activationKey);
      await expect(reconnect).toBeVisible();
      await expect(chip).toBeFocused();
      await adminPage.keyboard.press("Escape");
      await expect(preview).not.toBeVisible();
      await expect(chip).toBeFocused();
    }
  });

  test("keeps focused issue recovery open when the pointer leaves a hovered preview", async ({
    adminPage,
    browserName,
  }) => {
    const tabKey = browserName === "webkit" ? "Alt+Tab" : "Tab";
    const input = await openAgentComposer(adminPage);
    await waitForCircleSidebar(adminPage);
    await input.click();
    await pasteIssue(input);
    const chip = issueChip(input);
    await chip.hover();
    const preview = adminPage.getByRole("dialog", { name: "DEMO-123 issue details" });
    const reconnect = preview.getByRole("link", { name: /Connect or reconnect Linear/ });
    await expect(reconnect).toBeVisible();
    await expect(input).toBeFocused();

    await adminPage.keyboard.press(tabKey);
    await expect(chip).toBeFocused();
    await adminPage.keyboard.press(tabKey);
    await expect(reconnect).toBeFocused();
    await preview.hover();
    await adminPage.clock.install();
    await adminPage.mouse.move(0, 0);
    await adminPage.clock.runFor(1000);
    await expect(preview).toBeVisible();
    await expect(reconnect).toBeFocused();

    await adminPage.keyboard.press("Escape");
    await expect(preview).not.toBeVisible();
    await expect(chip).toBeFocused();
  });

  test("preserves a pasted reference through send, model input, rich reply, and reload", async ({
    adminPage,
  }) => {
    const input = await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");
    await input.click();
    await pasteIssue(input);
    await expect(issueChip(input)).toHaveAttribute("data-url", ISSUE_URL);
    await input.press("Enter");

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    const echoed = issueLink(adminPage.locator("blockquote"));
    await expect(echoed).toBeVisible({ timeout: 30_000 });
    await expect(echoed).toHaveAttribute("href", ISSUE_URL);
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => countConversationEvents(conversationIdFromPage(adminPage)), { timeout: 15_000 })
      .toBe(2);

    await adminPage.reload();
    await expect(echoed).toBeVisible();
    await expect(echoed).toHaveAttribute("href", ISSUE_URL);
    await expect(issueLink(adminPage)).toHaveCount(2);
  });
});

test.describe("Linear references on touch screens", () => {
  test("filters and inserts a search result, then opens its issue drawer", async ({
    browser,
    browserName,
    workspaceActors,
  }, testInfo) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      isMobile: browserName !== "firefox",
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      await mockLinearRequests(page, ({ tag, payload }) =>
        tag === "ResolveExternalReference"
          ? { value: ISSUE }
          : {
              value: {
                issues:
                  payload.filter === "active"
                    ? [ISSUE]
                    : Array.from({ length: 20 }, (_, index) => ({
                        ...ISSUE,
                        identifier: `DEMO-${index + 200}`,
                        url: `https://linear.app/example/issue/DEMO-${index + 200}`,
                        title: `Fixture issue ${index + 1}`,
                      })),
                nextCursor: null,
              },
            },
      );
      const input = await openAgentComposer(page);
      await input.tap();
      await input.pressSequentially("/linear fixture");
      const menu = searchMenu(page);
      const scrollbar = menu.locator("[data-scroll-area-scrollbar]");
      await expect(scrollbar).toBeVisible();
      await expect
        .poll(() =>
          menu.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            const viewport = window.visualViewport;
            return (
              bounds.top >= (viewport?.offsetTop ?? 0) &&
              bounds.bottom <= (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)
            );
          }),
        )
        .toBe(true);
      await menu.getByRole("menuitemradio", { name: "Recently active", exact: true }).tap();
      await expect(
        menu.getByRole("menuitemradio", { name: "Recently active", exact: true }),
      ).toBeChecked();
      await expect(
        menu.getByRole("menuitem", { name: /Fixture issue for recovery/ }),
      ).toBeAttached();
      await expect
        .poll(() =>
          menu.evaluate((element) => {
            const viewport = element.querySelector("[data-scroll-area-viewport]");
            const scrollbarElement = element.querySelector("[data-scroll-area-scrollbar]");
            if (!(viewport instanceof HTMLElement)) return false;
            const overflows = viewport.scrollHeight > viewport.clientHeight;
            const visible =
              scrollbarElement instanceof HTMLElement &&
              scrollbarElement.getBoundingClientRect().height > 0;
            return overflows === visible;
          }),
        )
        .toBe(true);
      await menu.getByRole("menuitem", { name: /Fixture issue for recovery/ }).tap();

      const chip = input.getByRole("button", {
        name: "Linear issue: DEMO-123, Fixture issue for recovery",
        exact: true,
      });
      await expect(menu).not.toBeVisible();
      await expect(chip).toHaveAttribute("data-provider", "linear");
      await expect(chip).toHaveAttribute("data-identifier", "DEMO-123");
      await expect(chip).toHaveAttribute("data-url", ISSUE_URL);
      await expect(input).not.toContainText("/linear");
      await chip.tap();

      const drawer = page.getByRole("dialog", {
        name: "DEMO-123, Fixture issue for recovery issue details",
        exact: true,
      });
      await expect(drawer.getByText(ISSUE.title, { exact: true })).toBeVisible();
      await expect(
        drawer.getByRole("link", { name: "Open in Linear", exact: true }),
      ).toHaveAttribute("href", ISSUE_URL);
      await expect(page).toHaveURL("/agents");
      await page.screenshot({ path: testInfo.outputPath("linear-touch-search-preview.png") });
    } finally {
      await context.close();
    }
  });

  test("shows a cooldown in the issue drawer and recovers without losing the draft", async ({
    browser,
    browserName,
    workspaceActors,
  }, testInfo) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      isMobile: browserName !== "firefox",
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      const state = { rateLimited: true, retryAt: 0 };
      await mockLinearRequests(page, () =>
        state.rateLimited
          ? {
              error: {
                _tag: "ExternalReferenceRateLimited",
                message: "Linear request limit reached",
                retryAt: state.retryAt,
              },
            }
          : { value: ISSUE },
      );
      const input = await openAgentComposer(page);
      const pausedAt = new Date(Date.now() + 1000);
      await page.clock.install();
      await page.clock.pauseAt(pausedAt);
      state.retryAt = pausedAt.getTime() + 10_000;
      await input.tap();
      await pasteIssue(input);
      await issueChip(input).tap();
      await page.clock.runFor(1000);

      const drawer = page.getByRole("dialog", { name: "DEMO-123 issue details" });
      const retry = drawer.getByRole("button", { name: "Try again", exact: true });
      await expect(drawer.getByText("Linear request limit reached", { exact: true })).toBeVisible();
      await expect(drawer.getByText(/Try again in \d+ seconds\./)).toBeVisible();
      await expect(retry).toBeDisabled();
      await expect(issueChip(input)).toHaveAttribute("data-url", ISSUE_URL);
      await page.screenshot({ path: testInfo.outputPath("linear-drawer-cooldown.png") });

      await page.clock.runFor(10_000);
      await expect(drawer.getByText("You can try again now.", { exact: true })).toBeVisible();
      await expect(retry).toBeEnabled();
      state.rateLimited = false;
      await retry.tap();
      const recovered = page.getByRole("dialog", {
        name: "DEMO-123, Fixture issue for recovery issue details",
        exact: true,
      });
      await expect(recovered.getByText("Linear request limit reached")).toHaveCount(0);
      await expect(recovered.getByRole("button", { name: "Try again", exact: true })).toHaveCount(
        0,
      );
      await expect(recovered.getByText("DEMO-123", { exact: true })).toBeVisible();
      await expect(
        recovered.getByRole("link", { name: "Open in Linear", exact: true }),
      ).toHaveAttribute("href", ISSUE_URL);
      await expect(page).toHaveURL("/agents");
      await expect(
        input.getByRole("button", {
          name: "Linear issue: DEMO-123, Fixture issue for recovery",
          exact: true,
        }),
      ).toHaveAttribute("data-url", ISSUE_URL);
      await page.screenshot({ path: testInfo.outputPath("linear-drawer-recovered.png") });
    } finally {
      await context.close();
    }
  });

  test("opens a drawer without navigating away from the draft", async ({
    browser,
    browserName,
    workspaceActors,
  }) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      isMobile: browserName !== "firefox",
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      const input = await openAgentComposer(page);
      await input.tap();
      await pasteIssue(input);
      await issueChip(input).tap();

      const drawer = page.getByRole("dialog", { name: "DEMO-123 issue details" });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByText("Issue unavailable", { exact: true })).toBeVisible();
      await expect(drawer.getByRole("link", { name: "Open in Linear" })).toHaveAttribute(
        "href",
        ISSUE_URL,
      );
      await expect(page).toHaveURL("/agents");
      await expect(issueChip(input)).toHaveAttribute("data-url", ISSUE_URL);
    } finally {
      await context.close();
    }
  });
});

const GITHUB_ISSUE_URL = "https://github.com/reintersect/reintersect/issues/1791";
const GITHUB_ISSUE_IDENTIFIER = "reintersect/reintersect#1791";
const GITHUB_ISSUE_TITLE = "Login form drops the password manager";
const GITHUB_FILE_PATH = "apps/dashboard/src/lib/auth/login.ts";
const GITHUB_FILE_NAME = "login.ts";
const GITHUB_FILE_IDENTIFIER = `reintersect/reintersect:${GITHUB_FILE_PATH}`;
const GITHUB_FILE_URL = `https://github.com/reintersect/reintersect/blob/dev/${GITHUB_FILE_PATH}`;

const GITHUB_SEARCH_ANSWER = {
  repositories: [
    {
      target: {
        provider: "github",
        kind: "repository",
        owner: "reintersect",
        repo: "reintersect",
        identifier: "reintersect/reintersect",
        url: "https://github.com/reintersect/reintersect",
      },
      repository: "reintersect/reintersect",
      title: "reintersect",
      description: null,
      private: true,
      defaultBranch: "dev",
    },
  ],
  issues: [
    {
      target: {
        provider: "github",
        kind: "issue",
        owner: "reintersect",
        repo: "reintersect",
        number: 1791,
        identifier: GITHUB_ISSUE_IDENTIFIER,
        url: GITHUB_ISSUE_URL,
      },
      repository: "reintersect/reintersect",
      title: GITHUB_ISSUE_TITLE,
      state: "open",
      stateReason: null,
      author: "octocat",
      updatedAt: null,
      commentCount: 7,
    },
  ],
  pullRequests: [
    {
      target: {
        provider: "github",
        kind: "pull_request",
        owner: "reintersect",
        repo: "reintersect",
        number: 1842,
        identifier: "reintersect/reintersect#1842",
        url: "https://github.com/reintersect/reintersect/pull/1842",
      },
      repository: "reintersect/reintersect",
      title: "Rework the login form",
      state: "open",
      draft: false,
      author: "octocat",
      updatedAt: null,
    },
  ],
  code: {
    items: [
      {
        target: {
          provider: "github",
          kind: "file",
          owner: "reintersect",
          repo: "reintersect",
          ref: "dev",
          path: GITHUB_FILE_PATH,
          identifier: GITHUB_FILE_IDENTIFIER,
          url: GITHUB_FILE_URL,
        },
        repository: "reintersect/reintersect",
        title: GITHUB_FILE_NAME,
        path: GITHUB_FILE_PATH,
        ref: "dev",
        language: "TypeScript",
      },
    ],
    unavailable: null,
  },
  truncated: false,
};

const mockGithubSearch = (page: Page) =>
  page.route("**/rpc/integrations", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const request = JSON.parse(firstLine) as { id: string; tag: string };
    if (request.tag !== "SearchGithub") {
      await route.fallback();
      return;
    }

    await route.fulfill({
      contentType: "application/ndjson",
      body: `${JSON.stringify({
        _tag: "Exit",
        requestId: request.id,
        exit: { _tag: "Success", value: GITHUB_SEARCH_ANSWER },
      })}\n`,
    });
  });

test.describe("GitHub references in agent chats", () => {
  test("ranks one /github list, narrows it with the tabs and inserts with the keyboard", async ({
    adminPage,
  }, testInfo) => {
    await mockGithubSearch(adminPage);
    const input = await openAgentComposer(adminPage);
    await input.click();
    await input.pressSequentially("/github login");

    const menu = adminPage.getByRole("menu", { name: "GitHub results" });
    await expect(
      menu.getByRole("menuitem", { name: new RegExp(GITHUB_ISSUE_TITLE) }),
    ).toBeVisible();
    await expect(menu.getByRole("menuitemradio")).toHaveCount(5);
    await expect(menu.getByRole("menuitemradio", { name: "All", exact: true })).toBeChecked();

    const rows = menu.getByRole("menuitem");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toHaveAccessibleName(new RegExp(GITHUB_ISSUE_TITLE));
    await expect(rows.nth(1)).toHaveAccessibleName(/login\.ts/);
    await expect(rows.nth(2)).toHaveAccessibleName(/Rework the login form/);
    await expect(rows.nth(3)).toHaveAccessibleName(/^reintersect/);
    await adminPage.screenshot({ path: testInfo.outputPath("github-search-ranked.png") });

    await input.press("Tab");
    await expect(menu.getByRole("menuitemradio", { name: "Repositories" })).toBeChecked();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAccessibleName(/^reintersect/);
    await expect(input).toBeFocused();
    await input.press("Shift+Tab");
    await expect(menu.getByRole("menuitemradio", { name: "All", exact: true })).toBeChecked();
    await expect(rows).toHaveCount(4);

    await input.press("Home");
    await input.press("ArrowDown");
    await input.press("Enter");

    const chip = input.getByRole("button", {
      name: `GitHub file: ${GITHUB_FILE_IDENTIFIER}, ${GITHUB_FILE_NAME}`,
      exact: true,
    });
    await expect(menu).not.toBeVisible();
    await expect(chip).toContainText(GITHUB_FILE_NAME);
    await expect(chip).toHaveAttribute("data-provider", "github");
    await expect(chip).toHaveAttribute("data-identifier", GITHUB_FILE_IDENTIFIER);
    await expect(chip).toHaveAttribute("data-url", GITHUB_FILE_URL);
    await expect(input).not.toContainText("/github");
  });

  test("opens a /github query that starts with a filter word on that tab", async ({
    adminPage,
  }) => {
    await mockGithubSearch(adminPage);
    const input = await openAgentComposer(adminPage);
    await input.click();
    await input.pressSequentially("/github issues login");

    const menu = adminPage.getByRole("menu", { name: "GitHub results" });
    await expect(menu.getByRole("menuitemradio", { name: "Issues" })).toBeChecked();
    await expect(menu.getByRole("menuitem")).toHaveCount(1);
    await expect(menu.getByRole("menuitem").first()).toHaveAccessibleName(
      new RegExp(GITHUB_ISSUE_TITLE),
    );
    await expect(input).toContainText("/github issues login");
  });
});
