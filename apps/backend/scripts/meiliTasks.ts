import type { Meilisearch, Task } from "meilisearch";

const MEILISEARCH_TASK_WAIT_OPTIONS = {
  interval: 100,
  timeout: 30 * 60 * 1000,
} as const;

const assertTaskSucceeded = (task: Task) => {
  if (task.status !== "succeeded") {
    throw new Error(
      `Meilisearch task ${task.uid} finished with status ${task.status}: ${task.error?.message ?? "unknown error"}`,
    );
  }
  return task;
};

export const waitForMeilisearchTask = async (meili: Meilisearch, taskUid: number) =>
  assertTaskSucceeded(await meili.tasks.waitForTask(taskUid, MEILISEARCH_TASK_WAIT_OPTIONS));

export const waitForMeilisearchTasks = async (
  meili: Meilisearch,
  taskUids: ReadonlyArray<number>,
) =>
  (await meili.tasks.waitForTasks(taskUids, MEILISEARCH_TASK_WAIT_OPTIONS)).map(
    assertTaskSucceeded,
  );
