import type { ProjectName, Stack } from "#types";

const APP_ROOT = "/api";

export const DELIVERY_PATH = `${APP_ROOT}/reintersect`;

export const NEXT_ROUTE_PATH = "src/app/api/[[...path]]/route.ts";

export const TASK_LINK_EXAMPLE = "https://tasks.example.com/tasks/TASK-1";

export const sourceDirectory = (stack: Stack) =>
  stack.template === "next" ? "src/reintersect" : "src";

export const isSelfHosted = (stack: Stack) => stack.template !== "hosted";

export const endpointOf = (name: ProjectName) => `https://${name.slug}.example.com${DELIVERY_PATH}`;

export const jsonFile = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
