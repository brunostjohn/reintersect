import type { GithubReferenceDetails } from "@reintersect/effect/schema";
import { expect, type Locator, type Page } from "@playwright/test";
import { deleteTestConnectorResource, writeTestConnectorResource } from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { getCurrentWorkspaceName } from "$e2e/fixtures/workspace";
import { agentTest, openAgentComposer } from "./helpers";

const test = agentTest;

const BASE = {
  provider: "github",
  owner: "reintersect",
  repo: "reintersect",
  identifier: "reintersect/reintersect",
  url: "https://github.com/reintersect/reintersect",
  title: "Keep long circle names from crowding the mobile header",
  description:
    "Preserve room for the navigation controls while allowing long circle names to truncate naturally. Includes keyboard and mobile coverage.",
} as const;

const GITHUB_PR = {
  ...BASE,
  kind: "pull_request",
  identifier: "reintersect/reintersect#1842",
  url: `${BASE.url}/pull/1842`,
  number: 1842,
  state: "open",
  draft: false,
  author: "octocat",
  baseBranch: "dev",
  headBranch: "fix/mobile-header",
  additions: 312,
  deletions: 48,
  changedFiles: 8,
  checks: {
    total: 4,
    failing: 0,
    running: 0,
    runUrl: "https://github.com/reintersect/reintersect/actions/runs/12345",
  },
  updatedAt: "2026-09-21T17:00:00Z",
} satisfies GithubReferenceDetails;

const GITHUB_REPOSITORY = {
  ...BASE,
  kind: "repository",
  title: "reintersect/reintersect",
  description: "Where conversations become shared understanding.",
  private: true,
  defaultBranch: "dev",
  language: "TypeScript",
  readmeExcerpt:
    '<p align="center"><img src="icon.svg" width="80" alt="Logo" /></p><h1 align="center">Reintersect</h1>\n\n## Getting started\nRun `pnpm install`, then start the workspace stack.\n\nA shared home for your team conversations, decisions, and work.',
  openPrCount: 12,
  pushedAt: "2026-09-21T17:00:00Z",
  updatedAt: "2026-09-21T17:00:00Z",
  archived: false,
} satisfies GithubReferenceDetails;

const GITHUB_RUN = {
  ...BASE,
  kind: "run",
  identifier: "reintersect/reintersect/actions/runs/4819",
  url: `${BASE.url}/actions/runs/4819`,
  runId: 4819,
  runNumber: 4819,
  workflowName: "CI",
  status: "completed",
  conclusion: "failure",
  event: "pull_request",
  actor: "octocat",
  headBranch: "fix/mobile-header",
  headSha: "7c21e0d1234567890",
  startedAt: "2026-09-21T17:00:00Z",
  completedAt: "2026-09-21T17:02:40Z",
  updatedAt: "2026-09-21T17:02:40Z",
  durationMs: 160_000,
  pullRequest: 1836,
  jobs: [
    {
      jobId: 1,
      name: "Lint and typecheck",
      status: "completed",
      conclusion: "success",
      startedAt: null,
      completedAt: null,
      durationMs: 58_000,
      failedStep: null,
    },
    {
      jobId: 2,
      name: "Unit tests",
      status: "completed",
      conclusion: "failure",
      startedAt: null,
      completedAt: null,
      durationMs: 102_000,
      failedStep: "Run vitest — mobile/header.test.ts",
    },
    {
      jobId: 3,
      name: "Build",
      status: "completed",
      conclusion: "skipped",
      startedAt: null,
      completedAt: null,
      durationMs: null,
      failedStep: null,
    },
    {
      jobId: 4,
      name: "Deploy preview",
      status: "completed",
      conclusion: "skipped",
      startedAt: null,
      completedAt: null,
      durationMs: null,
      failedStep: null,
    },
    ...Array.from({ length: 18 }, (_, index) => ({
      jobId: index + 5,
      name: `Integration shard ${index + 1}`,
      status: "completed",
      conclusion: "success",
      startedAt: null,
      completedAt: null,
      durationMs: 30_000,
      failedStep: null,
    })),
  ],
  totalJobs: 22,
  jobsUnavailable: false,
} satisfies GithubReferenceDetails;

const GITHUB_RUNNING_RUN = {
  ...GITHUB_RUN,
  status: "in_progress",
  conclusion: null,
} satisfies GithubReferenceDetails;

const GITHUB_WORKFLOW = {
  ...BASE,
  kind: "workflow",
  title: "CI",
  description: null,
  identifier: "reintersect/reintersect/actions/workflows/ci.yml",
  url: `${BASE.url}/actions/workflows/ci.yml`,
  state: "active",
  path: ".github/workflows/ci.yml",
} satisfies GithubReferenceDetails;

const GITHUB_JOB = {
  ...BASE,
  kind: "job",
  workflowName: "CI",
  runNumber: 6153,
  title: "Unit tests",
  description: null,
  identifier: "reintersect/reintersect/actions/runs/4819/job/2",
  url: `${BASE.url}/actions/runs/4819/job/2`,
  runId: 4819,
  jobId: 2,
  status: "completed",
  conclusion: "failure",
  startedAt: "2026-09-21T17:00:00Z",
  completedAt: "2026-09-21T17:01:42Z",
  durationMs: 102_000,
  failedStep: "Run vitest — mobile/header.test.ts",
  steps: [
    { number: 1, name: "Set up job", status: "completed", conclusion: "success", durationMs: 2000 },
    { number: 2, name: "Checkout", status: "completed", conclusion: "success", durationMs: 1000 },
    {
      number: 3,
      name: "Run vitest — mobile/header.test.ts",
      status: "completed",
      conclusion: "failure",
      durationMs: 99_000,
    },
    {
      number: 4,
      name: "Upload results",
      status: "completed",
      conclusion: "skipped",
      durationMs: 0,
    },
    { number: 5, name: "Complete job", status: "completed", conclusion: "success", durationMs: 0 },
  ],
} satisfies GithubReferenceDetails;

interface GithubFixtureRequest {
  id: string;
  tag: string;
}

type GithubFixtureResponse =
  | { value: GithubReferenceDetails }
  | { error: { _tag: "ExternalReferenceDisconnected"; message: string } };

const mockGithubRequests = (page: Page, response: () => GithubFixtureResponse) =>
  page.route("**/rpc/integrations", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const request = JSON.parse(firstLine) as GithubFixtureRequest;

    if (request.tag === "RefreshExternalReference") {
      await route.fulfill({
        contentType: "application/ndjson",
        body: `${JSON.stringify({
          _tag: "Exit",
          requestId: request.id,
          exit: {
            _tag: "Success",
            value: { status: "fresh", syncedAt: null, retryAt: null },
          },
        })}\n`,
      });
      return;
    }
    if (request.tag !== "ResolveExternalReference") {
      await route.fallback();
      return;
    }

    const result = response();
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

const pasteReference = (input: Locator, url: string) =>
  input.evaluate((element, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    element.dispatchEvent(event);
  }, url);

const referenceChip = (input: Locator) => input.getByRole("button", { name: /^GitHub / });

for (const details of [GITHUB_REPOSITORY, GITHUB_PR, GITHUB_WORKFLOW, GITHUB_RUN, GITHUB_JOB]) {
  test(`pastes a GitHub ${details.kind} and opens its details`, async ({ adminPage }, testInfo) => {
    await mockGithubRequests(adminPage, () => ({ value: details }));
    const input = await openAgentComposer(adminPage);
    await adminPage.emulateMedia({ colorScheme: "light" });
    await adminPage.evaluate(() => document.documentElement.classList.remove("dark"));
    await input.click();
    await pasteReference(input, details.url);
    const chip = referenceChip(input);
    await expect(chip).toHaveAttribute("data-provider", "github");
    await expect(chip).toHaveAttribute("data-url", details.url);
    await chip.hover();
    const card = adminPage.getByRole("dialog");
    await expect(card.getByRole("link", { name: /^Open .+ in GitHub$/ })).toHaveAttribute(
      "href",
      details.url,
    );
    if (details.kind === "run") {
      await expect(card.getByRole("list", { name: "Jobs" }).getByRole("link")).toHaveCount(22);
      const lastJob = card.getByRole("link", {
        name: /Integration shard 18/,
        exact: true,
      });
      await lastJob.scrollIntoViewIfNeeded();
      await expect(lastJob).toBeInViewport({ ratio: 1 });
      await expect(lastJob).toHaveAttribute("href", `${BASE.url}/actions/runs/4819/job/22`);
      await expect(lastJob).toHaveAttribute("target", "_blank");
      await card
        .getByRole("link", {
          name: /Lint and typecheck/,
          exact: true,
        })
        .scrollIntoViewIfNeeded();
      await expect(card.getByText("Unit tests", { exact: true })).toBeVisible();
      await expect(
        card.getByText("Run vitest — mobile/header.test.ts", { exact: true }),
      ).toBeVisible();
    }
    if (details.kind === "pull_request") {
      await expect(
        card.getByRole("link", { name: /4 checks.*View latest workflow run for these checks/ }),
      ).toHaveAttribute("href", GITHUB_PR.checks.runUrl);
    }
    if (details.kind === "job") {
      await expect(card.getByRole("link", { name: "CI #6153" })).toHaveAttribute(
        "href",
        `${BASE.url}/actions/runs/${details.runId}`,
      );
      const stages = card.getByRole("list", { name: "Job steps" });
      await expect(stages.getByRole("listitem")).toHaveCount(5);
      await expect(stages.getByText("Set up job", { exact: true })).toBeVisible();
      await expect(stages.getByText("1m 39s", { exact: true })).toBeVisible();
      await expect(card.getByRole("list", { name: "Jobs", exact: true })).toHaveCount(0);
    }
    if (details.kind === "repository") {
      await expect(card.getByText("Reintersect", { exact: true })).toHaveCount(1);
      await expect(card.getByText("Getting started", { exact: true })).toBeVisible();
      await expect(card).not.toContainText('<p align="center">');
      await expect(card.locator("img")).toHaveCount(0);
    }
    await adminPage.screenshot({ path: testInfo.outputPath(`github-${details.kind}-desktop.png`) });
    await adminPage.emulateMedia({ colorScheme: "dark" });
    await adminPage.evaluate(() => document.documentElement.classList.add("dark"));
    await adminPage.screenshot({ path: testInfo.outputPath(`github-${details.kind}-dark.png`) });
    await adminPage.keyboard.press("Escape");
    await expect(card).not.toBeVisible();
    await expect(chip).toHaveAttribute("data-url", details.url);
  });
}

test("refreshes a running action card to completion", async ({ adminPage, workspaceActors }) => {
  const organizationId = workspaceActors.workspace.id;
  const externalRef = await writeTestConnectorResource({
    details: GITHUB_RUNNING_RUN,
    organizationId,
  });
  await mockGithubRequests(adminPage, () => ({ value: GITHUB_RUNNING_RUN }));
  const input = await openAgentComposer(adminPage);
  await input.click();
  await pasteReference(input, GITHUB_RUN.url);
  await referenceChip(input).hover();
  const card = adminPage.getByRole("dialog");
  await expect(card.getByText("Running", { exact: true })).toBeVisible({ timeout: 30_000 });
  await writeTestConnectorResource({ details: GITHUB_RUN, organizationId });
  await expect(card.getByText("Failed", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(card.getByText("Unit tests", { exact: true })).toBeVisible();
  await deleteTestConnectorResource({ externalRef, organizationId });
});

test("shows GitHub recovery while retaining the pasted reference", async ({
  adminPage,
  workspaceActors,
}) => {
  await mockGithubRequests(adminPage, () => ({
    error: { _tag: "ExternalReferenceDisconnected", message: "Disconnected" },
  }));
  const input = await openAgentComposer(adminPage);
  await expect(getCurrentWorkspaceName(adminPage)).toHaveText(workspaceActors.workspace.name, {
    timeout: 30_000,
  });
  await input.click();
  await pasteReference(input, GITHUB_PR.url);
  const chip = referenceChip(input);
  await chip.hover();
  const card = adminPage.getByRole("dialog");
  await expect(card.getByRole("link", { name: /Connect or reconnect GitHub/ })).toHaveAttribute(
    "href",
    "/settings/workspace/integrations",
  );
  await expect(card.getByRole("link", { name: "Open in GitHub", exact: true })).toHaveAttribute(
    "href",
    GITHUB_PR.url,
  );
  await expect(chip).toHaveAttribute("data-url", GITHUB_PR.url);
});

for (const details of [GITHUB_REPOSITORY, GITHUB_PR, GITHUB_RUN, GITHUB_JOB]) {
  test(`opens a GitHub ${details.kind} drawer on touch`, async ({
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
      await mockGithubRequests(page, () => ({ value: details }));
      const input = await openAgentComposer(page);
      await input.tap();
      await pasteReference(input, details.url);
      await referenceChip(input).tap();
      const drawer = page.getByRole("dialog");
      await expect(drawer.getByRole("link", { name: /^Open .+ in GitHub$/ })).toHaveAttribute(
        "href",
        details.url,
      );
      await expect(page).toHaveURL("/agents");
      await expect(drawer.getByRole("link", { name: /^Open .+ in GitHub$/ })).toBeInViewport({
        ratio: 1,
      });
      if (details.kind === "job") {
        await expect(drawer.getByRole("link", { name: "CI #6153" })).toBeInViewport({ ratio: 1 });
      }
      await page.screenshot({ path: testInfo.outputPath(`github-${details.kind}-mobile.png`) });
    } finally {
      await context.close();
    }
  });
}

for (const details of [GITHUB_REPOSITORY, GITHUB_PR]) {
  test(`keeps the ${details.kind} card open while crossing the hover gap`, async ({
    adminPage,
  }) => {
    await mockGithubRequests(adminPage, () => ({ value: details }));
    const input = await openAgentComposer(adminPage);
    await input.click();
    await pasteReference(input, details.url);
    const chip = referenceChip(input);
    await chip.hover();
    const card = adminPage.getByRole("dialog");
    await expect(card.getByRole("link", { name: /^Open .+ in GitHub$/ })).toBeVisible();
    await card.evaluate((element) =>
      Promise.allSettled(
        element.getAnimations({ subtree: true }).map((animation) => animation.finished),
      ),
    );
    const triggerBox = await chip.boundingBox();
    const cardBox = await card.boundingBox();
    if (!(triggerBox && cardBox)) throw new Error("Missing reference geometry");
    const above = cardBox.y < triggerBox.y;
    const gapY = above
      ? (cardBox.y + cardBox.height + triggerBox.y) / 2
      : (triggerBox.y + triggerBox.height + cardBox.y) / 2;
    await adminPage.clock.install();
    await adminPage.mouse.move(triggerBox.x + triggerBox.width / 2, gapY);
    await adminPage.clock.fastForward(500);
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await card.getByRole("link", { name: /^Open .+ in GitHub$/ }).hover();
    await adminPage.clock.fastForward(500);
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await card.getByRole("link", { name: /^Open .+ in GitHub$/ }).click({ trial: true });
    await adminPage.mouse.move(0, 0);
    await adminPage.clock.fastForward(500);
    await expect(chip).toHaveAttribute("aria-expanded", "false");
  });
}

test("closes the clicked card when another reference is hovered", async ({ adminPage }) => {
  await mockGithubRequests(adminPage, () => ({ value: GITHUB_REPOSITORY }));
  const input = await openAgentComposer(adminPage);
  await input.click();
  await pasteReference(input, GITHUB_REPOSITORY.url);
  await input.press("End");
  await input.press("Space");
  await pasteReference(input, GITHUB_REPOSITORY.url);
  const chips = referenceChip(input);
  await expect(chips).toHaveCount(2);
  await chips.nth(0).click();
  await expect(chips.nth(0)).toHaveAttribute("aria-expanded", "true");
  await chips.nth(1).hover();
  await expect(chips.nth(1)).toHaveAttribute("aria-expanded", "true");
  await expect(chips.nth(0)).toHaveAttribute("aria-expanded", "false");
  await expect(adminPage.getByRole("dialog")).toHaveCount(1);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 667, height: 375 },
]) {
  test(`keeps long job context reachable at ${viewport.width}x${viewport.height}`, async ({
    browser,
    workspaceActors,
  }, testInfo) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      viewport,
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();
    const details = {
      ...GITHUB_JOB,
      workflowName: "Deploy production services and run the full integration suite",
      runNumber: 123_456,
      title: "Validate a very long job title across all application environments",
    };
    try {
      await mockGithubRequests(page, () => ({ value: details }));
      const input = await openAgentComposer(page);
      await input.tap();
      await pasteReference(input, details.url);
      await referenceChip(input).tap();
      const drawer = page.getByRole("dialog");
      const parent = drawer.getByRole("link", { name: /Deploy production services.*123456/ });
      await expect(parent).toBeVisible();
      await drawer.evaluate((element) =>
        Promise.allSettled(
          element.getAnimations({ subtree: true }).map((animation) => animation.finished),
        ),
      );
      await parent.scrollIntoViewIfNeeded();
      await expect(parent).toBeInViewport({ ratio: 0.99 });
      await expect(parent.getByText("#123456", { exact: true })).toBeVisible();
      await expect(parent).toHaveAttribute("href", `${BASE.url}/actions/runs/${details.runId}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await expect
        .poll(() =>
          parent.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return (
              rect.top >= (visualViewport?.offsetTop ?? 0) &&
              rect.bottom <=
                (visualViewport?.height ?? innerHeight) + (visualViewport?.offsetTop ?? 0)
            );
          }),
        )
        .toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`job-${viewport.width}x${viewport.height}.png`),
        animations: "disabled",
      });
      await parent.tap({ trial: true });
      await page.keyboard.press("Escape");
      await expect(drawer).not.toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test("keyboard reaches and scrolls job stages, then returns focus on Escape", async ({
  adminPage,
}) => {
  const details = {
    ...GITHUB_JOB,
    steps: Array.from({ length: 20 }, (_, index) => ({
      number: index + 1,
      name: `Stage ${index + 1}`,
      status: "completed",
      conclusion: "success",
      durationMs: 1000,
    })),
  };
  await mockGithubRequests(adminPage, () => ({ value: details }));
  const input = await openAgentComposer(adminPage);
  await input.click();
  await pasteReference(input, details.url);
  const chip = referenceChip(input);
  await chip.focus();
  const card = adminPage.getByRole("dialog");
  await expect(card).toBeVisible();
  const stages = card.getByRole("region", { name: "Job stages" });
  await expect(stages).toBeVisible({ timeout: 30_000 });
  await adminPage.keyboard.press("Tab");
  await adminPage.keyboard.press("Tab");
  await adminPage.keyboard.press("Tab");
  await expect(stages).toBeFocused();
  await adminPage.keyboard.press("End");
  await expect(stages.getByText("Stage 20", { exact: true })).toBeInViewport({ ratio: 1 });
  await adminPage.keyboard.press("Escape");
  await expect(card).not.toBeVisible();
  await expect(chip).toBeFocused();
});
