import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId, test } from "$e2e/fixtures";
import {
  deleteEnvironmentVariablesForMember,
  deleteWorkspaceEnvironmentVariables,
  getPersonalEnvironmentVariableKeys,
  getWorkspaceEnvironmentVariableKeys,
} from "$e2e/fixtures/agentEnvironmentVariables";

const AGENT_ENVIRONMENT_VARIABLES_RPC = "**/rpc/agent-environment-variables";

const SHORT_VIEWPORT = { width: 375, height: 320 } as const;

const SHORT_VIEWPORT_DIALOG_LIMIT = 288;

const PENDING_SAVE_MS = 3000;

const uniqueKey = () => {
  const suffix = shortId().toUpperCase();
  return `E2E_TOKEN_${suffix.replace(/[^A-Z0-9]/g, "")}`;
};

const uniqueSecret = () => `sk-e2e-${shortId()}`;

const editVariableButton = (page: Page, key: string) =>
  page.getByRole("button", { name: `Edit ${key}`, exact: true });

const deleteVariableButton = (page: Page, key: string) =>
  page.getByRole("button", { name: `Delete ${key}`, exact: true });

const maskedValue = (page: Page) => page.getByTestId("masked-environment-variable").first();

const saveVariableButton = (page: Page) =>
  page.getByRole("button", { name: "Save variable", exact: true });

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const rpcRequestId = (postData: string | null) => {
  const firstLine = (postData ?? "").split("\n").find(Boolean) ?? "{}";
  const { id } = JSON.parse(firstLine) as { id?: string };

  return id;
};

const rejectSaveAsDuplicate = (page: Page, key: string) =>
  page.route(AGENT_ENVIRONMENT_VARIABLES_RPC, (route) =>
    route.fulfill({
      contentType: "application/ndjson",
      body: `${JSON.stringify({
        _tag: "Exit",
        requestId: rpcRequestId(route.request().postData()),
        exit: {
          _tag: "Failure",
          cause: {
            _tag: "Fail",
            error: {
              _tag: "AgentEnvironmentVariableDuplicateError",
              key,
              message: `${key} already exists`,
            },
          },
        },
      })}\n`,
    }),
  );

const holdSave = (page: Page, ms: number) =>
  page.route(AGENT_ENVIRONMENT_VARIABLES_RPC, async (route) => {
    await wait(ms);
    await route.continue();
  });

const openAddVariableDialog = async (page: Page) => {
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Add environment variable");
};

const addVariable = async (page: Page, key: string, value: string) => {
  await openAddVariableDialog(page);
  await page.getByLabel("Variable name").fill(key);
  await page.getByLabel("Value", { exact: true }).fill(value);
  await saveVariableButton(page).click();
};

const deleteVariable = async (page: Page, key: string) => {
  await deleteVariableButton(page, key).click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Delete ${key}?`);
  await dialog.getByRole("button", { name: "Delete variable", exact: true }).click();

  await expect(page.getByText("Environment variable deleted")).toBeVisible();
  await expect(editVariableButton(page, key)).toBeHidden();
};

test.describe("Settings: Agent environment variables", () => {
  test("an owner adds, edits, and deletes a personal variable", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const key = uniqueKey();
    const secret = uniqueSecret();
    const replacementSecret = uniqueSecret();

    try {
      await page.goto("/settings/agents/env-vars");
      await expect(
        page.getByRole("heading", { name: "Environment variables", level: 1 }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Your variables", level: 2 })).toBeVisible();

      await addVariable(page, key, secret);

      await expect(editVariableButton(page, key)).toBeVisible({ timeout: 15_000 });
      await expect(maskedValue(page)).toBeVisible();
      await expect(page.locator("body")).not.toContainText(secret);
      await expect
        .poll(() => getPersonalEnvironmentVariableKeys(workspaceActors.admin.memberId), {
          timeout: 15_000,
        })
        .toContain(key);

      await editVariableButton(page, key).click();
      await expect(page.getByRole("dialog")).toContainText("Edit environment variable");
      await page.getByLabel("Replacement value").fill(replacementSecret);
      await saveVariableButton(page).click();

      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(editVariableButton(page, key)).toBeVisible();
      await expect(page.locator("body")).not.toContainText(replacementSecret);

      await deleteVariable(page, key);

      await expect
        .poll(() => getPersonalEnvironmentVariableKeys(workspaceActors.admin.memberId), {
          timeout: 15_000,
        })
        .not.toContain(key);
    } finally {
      await deleteEnvironmentVariablesForMember(workspaceActors.admin.memberId);
    }
  });

  test("a duplicate key is rejected", async ({ adminPage: page, workspaceActors }) => {
    const key = uniqueKey();

    try {
      await page.goto("/settings/agents/env-vars");
      await addVariable(page, key, uniqueSecret());
      await expect(editVariableButton(page, key)).toBeVisible({ timeout: 15_000 });

      await openAddVariableDialog(page);
      await page.getByLabel("Variable name").fill(key);
      await page.getByLabel("Value", { exact: true }).fill(uniqueSecret());
      await saveVariableButton(page).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("alert")).toHaveText(
        "A variable with this name already exists.",
      );
      await expect(dialog).toContainText("Add environment variable");

      const serverKey = uniqueKey();
      const serverSecret = uniqueSecret();
      const value = page.getByLabel("Value", { exact: true });

      await rejectSaveAsDuplicate(page, serverKey);
      await page.getByLabel("Variable name").fill(serverKey);
      await value.fill(serverSecret);
      await saveVariableButton(page).click();

      await expect(dialog.getByRole("alert")).toHaveText(
        `A variable named ${serverKey} already exists.`,
      );
      await expect(value).toHaveValue(serverSecret);

      await expect
        .poll(() => getPersonalEnvironmentVariableKeys(workspaceActors.admin.memberId), {
          timeout: 15_000,
        })
        .toEqual([key]);
    } finally {
      await page.unroute(AGENT_ENVIRONMENT_VARIABLES_RPC);
      await deleteEnvironmentVariablesForMember(workspaceActors.admin.memberId);
    }
  });

  test("a short viewport can still reach Save", async ({ adminPage: page }) => {
    await page.setViewportSize(SHORT_VIEWPORT);
    await page.goto("/settings/agents/env-vars");

    await openAddVariableDialog(page);

    const save = saveVariableButton(page);

    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeVisible();
    await expect(save).toBeInViewport();

    const bounds = await page.getByRole("dialog").boundingBox();
    if (!bounds) throw new Error("The environment variable dialog has no bounds");

    expect(bounds.height).toBeLessThanOrEqual(SHORT_VIEWPORT_DIALOG_LIMIT);
  });

  test("a pending save cannot be dismissed", async ({ adminPage: page, workspaceActors }) => {
    const key = uniqueKey();

    try {
      await page.goto("/settings/agents/env-vars");

      await openAddVariableDialog(page);
      await page.getByLabel("Variable name").fill(key);
      await page.getByLabel("Value", { exact: true }).fill(uniqueSecret());

      await holdSave(page, PENDING_SAVE_MS);
      await saveVariableButton(page).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Saving…");
      await expect(dialog.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);

      await page.keyboard.press("Escape");
      await expect(dialog).toContainText("Saving…");

      await page.locator("[data-dialog-overlay]").click({ position: { x: 4, y: 4 } });
      await expect(dialog).toContainText("Saving…");

      await expect(dialog).toBeHidden({ timeout: 15_000 });
      await expect(editVariableButton(page, key)).toBeVisible({ timeout: 15_000 });
    } finally {
      await page.unroute(AGENT_ENVIRONMENT_VARIABLES_RPC);
      await deleteEnvironmentVariablesForMember(workspaceActors.admin.memberId);
    }
  });

  test("the delete confirmation names what happens to running agents", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const key = uniqueKey();

    try {
      await page.goto("/settings/agents/env-vars");
      await addVariable(page, key, uniqueSecret());
      await expect(editVariableButton(page, key)).toBeVisible({ timeout: 15_000 });

      await deleteVariableButton(page, key).click();

      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText(`Delete ${key}?`);
      await expect(dialog).toContainText("won't receive this variable");
      await expect(dialog).toContainText("lose it on their next command");

      await expect(
        dialog.getByRole("button", { name: "Delete variable", exact: true }),
      ).toHaveClass(/bg-destructive/);
    } finally {
      await deleteEnvironmentVariablesForMember(workspaceActors.admin.memberId);
    }
  });

  test("workspace defaults are owner-only", async ({ adminPage, userPage, workspaceActors }) => {
    const key = uniqueKey();

    try {
      await userPage.goto("/settings/workspace/agents/env-vars");
      await expect(userPage).toHaveURL("/settings/workspace/profile");

      await adminPage.goto("/settings/workspace/agents/env-vars");
      await expect(
        adminPage.getByRole("heading", { name: "Workspace defaults", level: 2 }),
      ).toBeVisible();

      await addVariable(adminPage, key, uniqueSecret());

      await expect(editVariableButton(adminPage, key)).toBeVisible({ timeout: 15_000 });
      await expect
        .poll(() => getWorkspaceEnvironmentVariableKeys(workspaceActors.workspace.id), {
          timeout: 15_000,
        })
        .toContain(key);

      await deleteVariable(adminPage, key);

      await expect
        .poll(() => getWorkspaceEnvironmentVariableKeys(workspaceActors.workspace.id), {
          timeout: 15_000,
        })
        .not.toContain(key);
    } finally {
      await deleteWorkspaceEnvironmentVariables(workspaceActors.workspace.id);
    }
  });
});
