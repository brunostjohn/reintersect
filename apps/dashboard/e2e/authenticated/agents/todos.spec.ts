import { expect } from "@playwright/test";
import { createUnfinishedAgentConversation, shortId } from "$e2e/fixtures";
import { getConversationTodos, setConversationTodos } from "$e2e/fixtures/agentTodos";
import { agentComposerInput, agentTest, openAgentComposer } from "./helpers";

const test = agentTest;

test.describe("agent todos", () => {
  test("a conversation with todos shows them in the queue panel with finished ones last", async ({
    adminPage,
    workspaceActors,
  }) => {
    const suffix = shortId();
    const completedTitle = `Draft the outline ${suffix}`;
    const inProgressTitle = `Ship the migration ${suffix}`;
    const inProgressDescription = `Backfill every column ${suffix}`;
    const pendingTitle = `Write the changelog ${suffix}`;

    const { id, cleanup } = await createUnfinishedAgentConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Todos ${suffix}`,
      hasError: false,
    });

    try {
      await setConversationTodos(id, [
        { id: `todo-done-${suffix}`, title: completedTitle, status: "completed" },
        {
          id: `todo-progress-${suffix}`,
          title: inProgressTitle,
          description: inProgressDescription,
          status: "in_progress",
        },
        { id: `todo-pending-${suffix}`, title: pendingTitle, status: "pending" },
      ]);

      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });
      await expect(adminPage.getByTestId("agentQueuePanel")).toBeVisible({ timeout: 30_000 });

      const todoRows = adminPage.getByTestId("agentQueueTodo");
      await expect(todoRows).toHaveCount(3);
      await expect(todoRows.nth(0)).toContainText(inProgressTitle);
      await expect(todoRows.nth(0)).toContainText(inProgressDescription);
      await expect(todoRows.nth(1)).toContainText(pendingTitle);
      await expect(todoRows.nth(2)).toContainText(completedTitle);

      await expect(todoRows.nth(2).locator(".line-through")).toHaveText(completedTitle);
      await expect(todoRows.nth(0).locator(".line-through")).toHaveCount(0);
    } finally {
      await cleanup();
    }
  });

  test("the continuity row on the new conversation surface names the next todo", async ({
    adminPage,
    workspaceActors,
  }) => {
    const suffix = shortId();
    const title = `Todos ${suffix}`;
    const inProgressTitle = `Restore the backup ${suffix}`;
    const firstPendingTitle = `Audit the queue ${suffix}`;
    const secondPendingTitle = `Retire the flag ${suffix}`;

    const { id, cleanup } = await createUnfinishedAgentConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title,
      hasError: false,
    });

    try {
      await setConversationTodos(id, [
        { id: `todo-done-${suffix}`, title: `Collect the logs ${suffix}`, status: "completed" },
        { id: `todo-progress-${suffix}`, title: inProgressTitle, status: "in_progress" },
        { id: `todo-pending-${suffix}`, title: firstPendingTitle, status: "pending" },
      ]);

      await openAgentComposer(adminPage);

      const row = adminPage.getByTestId("agentContinuityRow").filter({ hasText: title });
      await expect(row).toContainText(`Next · ${inProgressTitle}`, { timeout: 30_000 });

      await setConversationTodos(id, [
        { id: `todo-pending-${suffix}`, title: firstPendingTitle, status: "pending" },
        { id: `todo-next-${suffix}`, title: secondPendingTitle, status: "pending" },
      ]);
      expect(await getConversationTodos(id)).toHaveLength(2);

      await adminPage.reload({ waitUntil: "load" });

      await expect(row).toContainText(`Next · ${firstPendingTitle}`, { timeout: 30_000 });
    } finally {
      await cleanup();
    }
  });
});
