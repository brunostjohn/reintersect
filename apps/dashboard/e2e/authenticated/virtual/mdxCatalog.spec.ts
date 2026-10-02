import { agentTurnRows } from "$e2e/fixtures/agentTurns";
import {
  AGENT_KITCHEN_SINK_URL,
  expect,
  expectNoBoundary,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

const STEPS_VARIANT = "ltksdx10";

const CHECKS: { variant: string; probe: string }[] = [
  { variant: "ltksdx01", probe: "text=paused" },
  { variant: "ltksdx02", probe: "kbd" },
  { variant: "ltksdx05", probe: "text=Rotate the key first" },
  { variant: STEPS_VARIANT, probe: "text=Create the branch" },
  { variant: "ltksdx11", probe: "text=-18%" },
  { variant: "ltksdx12", probe: '[role="tab"]' },
  { variant: "ltksdx13", probe: "text=Draft a reply to the reporter" },
  { variant: "ltksdx14", probe: 'img[alt="Walnut standing desk"]' },
  { variant: "ltksdx17", probe: "text=Best docs, weakest API limits." },
  { variant: "ltksdx18", probe: "text=Can I export archived circles?" },
  { variant: "ltksdx19", probe: 'a:has-text("Deploy to staging")' },
  { variant: "ltksdx20", probe: 'img[alt="Deploy panel button"]' },
  { variant: "ltksdx22", probe: "text=Deploys per week" },
  { variant: "ltksdx23", probe: "text=p95 response time" },
  { variant: "ltksdx24", probe: "text=Workspace storage" },
  { variant: "ltksdx25", probe: "text=Responses by provider" },
];

test("renders every mdx catalog variant without an error boundary", async ({ virtualPage }) => {
  for (const { variant, probe } of CHECKS) {
    await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-${variant}`, { waitUntil: "load" });
    await settleSurface(virtualPage);

    await expect(virtualPage.locator(probe).first()).toBeVisible({ timeout: 15_000 });
    await expectNoBoundary(virtualPage);
  }
});

test("steps render exactly one marker per step", async ({ virtualPage }) => {
  await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-${STEPS_VARIANT}`, { waitUntil: "load" });
  await settleSurface(virtualPage);

  const stepsRow = agentTurnRows(virtualPage, STEPS_VARIANT)
    .filter({ hasText: "Create the branch" })
    .first();

  await expect(stepsRow.locator("ol > li")).toHaveCount(3);
  await expect(stepsRow).not.toContainText("1 1");
  await expectNoBoundary(virtualPage);
});

test("tabs switch panels on click", async ({ virtualPage }) => {
  await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-ltksdx12`, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await virtualPage.getByRole("tab", { name: "bun" }).click();

  await expect(virtualPage.locator('[role="tabpanel"]:not([hidden])')).toContainText("bun add");
  await expectNoBoundary(virtualPage);
});

test("gallery thumbnails share one viewer you can step through", async ({ virtualPage }) => {
  await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-ltksdx14`, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await virtualPage.getByLabel("View image 1: Walnut standing desk").click();

  const viewer = virtualPage.getByRole("dialog", { name: "Image viewer" });

  await expect(viewer).toContainText("1 / 4");
  await expect(viewer.getByRole("button", { name: "Previous", exact: true })).toBeEnabled();
  await expect(viewer.getByRole("button", { name: "Next", exact: true })).toBeEnabled();

  await virtualPage.keyboard.press("ArrowRight");
  await expect(viewer).toContainText("2 / 4");
  await expect(viewer).toContainText("White sit-stand desk");

  await viewer.getByRole("button", { name: "Next", exact: true }).click();
  await expect(viewer).toContainText("3 / 4");

  await viewer.getByRole("button", { name: /^View image 4:/ }).click();
  await expect(viewer).toContainText("4 / 4");
  await expect(viewer.getByRole("button", { name: "Next", exact: true })).toBeEnabled();

  await viewer.getByRole("button", { name: "Next", exact: true }).click();
  await expect(viewer).toContainText("1 / 4");
  await viewer.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(viewer).toContainText("4 / 4");

  await virtualPage.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expectNoBoundary(virtualPage);
});

test("gallery can close while its opening animation is running", async ({ virtualPage }) => {
  await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-ltksdx14`, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await virtualPage.getByLabel("View image 1: Walnut standing desk").click();

  const viewer = virtualPage.getByRole("dialog", { name: "Image viewer" });

  await expect(viewer.getByRole("status")).toBeVisible();
  await virtualPage.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expectNoBoundary(virtualPage);
});
