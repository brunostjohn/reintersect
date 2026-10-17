import type { GeneratedFile, ProjectPlan } from "#types";
import { DEPLOY_WORKFLOW_PATH, deployWorkflow } from "@reintersect/deploy-action/workflow";
import { Array, Match, Option } from "effect";
import { agentsDoc } from "./agentsDoc";
import {
  EFFECT_APP_TEST,
  EFFECT_TASK_BLOCK,
  EFFECT_TASK_REFERENCE,
  EFFECT_TASKS,
  effectApp,
  effectServer,
} from "./effectSources";
import {
  EFFECT_FILE_AS_TASK,
  EFFECT_TASK_COMMAND,
  PROMISE_FILE_AS_TASK,
  PROMISE_TASK_COMMAND,
} from "./invocationSources";
import {
  DELIVERY_PATH,
  endpointOf,
  isSelfHosted,
  NEXT_ROUTE_PATH,
  sourceDirectory,
} from "./layout";
import { packageJson, packageManagerPin } from "./manifests";
import {
  PROMISE_APP_TEST,
  PROMISE_TASK_BLOCK,
  PROMISE_TASK_REFERENCE,
  PROMISE_TASKS,
  promiseApp,
} from "./promiseSources";
import { readmeDoc } from "./readmeDoc";
import { EFFECT_SCHEMAS, promiseSchemas } from "./schemas";
import { SKILL_PATH, skillDoc } from "./skillDoc";
import {
  CLAUDE_MD,
  DEV_VARS_EXAMPLE,
  ENV_EXAMPLE,
  gitignore,
  honoServer,
  NEXT_ROUTE,
  pnpmWorkspace,
} from "./support";
import { tsconfigJson } from "./tsconfig";
import { WORKSPACE_CONFIGURATION_PATH, workspaceConfiguration } from "./workspaceConfiguration";

export { SKILL_PATH } from "./skillDoc";

const file = (path: string, content: string): GeneratedFile => ({ path, content });

const appSources = (plan: ProjectPlan) =>
  Match.value(plan.stack).pipe(
    Match.when({ template: "effect" }, () => ({
      "schemas.ts": EFFECT_SCHEMAS,
      "tasks.ts": EFFECT_TASKS,
      "taskBlock.tsx": EFFECT_TASK_BLOCK,
      "taskReference.ts": EFFECT_TASK_REFERENCE,
      "taskCommand.tsx": EFFECT_TASK_COMMAND,
      "fileAsTask.tsx": EFFECT_FILE_AS_TASK,
      "app.ts": effectApp({ name: plan.name, endpoint: endpointOf(plan.name) }),
      "app.test.ts": EFFECT_APP_TEST,
    })),
    Match.orElse((stack) => ({
      "schemas.ts": promiseSchemas(stack.schema),
      "tasks.ts": PROMISE_TASKS,
      "taskBlock.tsx": PROMISE_TASK_BLOCK,
      "taskReference.ts": PROMISE_TASK_REFERENCE,
      "taskCommand.tsx": PROMISE_TASK_COMMAND,
      "fileAsTask.tsx": PROMISE_FILE_AS_TASK,
      "app.ts": promiseApp({
        name: plan.name,
        endpoint: isSelfHosted(stack) ? endpointOf(plan.name) : undefined,
      }),
      "app.test.ts": PROMISE_APP_TEST,
    })),
  );

const mountFiles = (plan: ProjectPlan) =>
  Match.value(plan.stack.template).pipe(
    Match.when("next", () => [file(NEXT_ROUTE_PATH, NEXT_ROUTE)]),
    Match.when("hono-bun", () => [file("src/server.ts", honoServer(plan.name))]),
    Match.when("effect", () => [file("src/server.ts", effectServer(DELIVERY_PATH))]),
    Match.when("hosted", () => []),
    Match.exhaustive,
  );

export const generateProject = (plan: ProjectPlan): ReadonlyArray<GeneratedFile> => {
  const source = sourceDirectory(plan.stack);

  return [
    file("package.json", packageJson(plan)),
    file("tsconfig.json", tsconfigJson(plan.stack)),
    file(".gitignore", gitignore(plan.stack)),
    file(".dev.vars.example", DEV_VARS_EXAMPLE),
    ...(isSelfHosted(plan.stack) ? [file(".env.example", ENV_EXAMPLE)] : []),
    file("README.md", readmeDoc(plan)),
    file("AGENTS.md", agentsDoc(plan)),
    file("CLAUDE.md", CLAUDE_MD),
    file(SKILL_PATH, skillDoc(plan)),
    file(DEPLOY_WORKFLOW_PATH, deployWorkflow({ packageManager: plan.packageManager.name })),
    file(
      WORKSPACE_CONFIGURATION_PATH,
      workspaceConfiguration({
        packageManager: plan.packageManager.name,
        packageManagerPinned: Option.isSome(packageManagerPin(plan)),
      }),
    ),
    ...Array.map(Object.entries(appSources(plan)), ([name, content]) =>
      file(`${source}/${name}`, content),
    ),
    ...mountFiles(plan),
    ...(plan.packageManager.name === "pnpm"
      ? [file("pnpm-workspace.yaml", pnpmWorkspace(plan.packageManager))]
      : []),
  ];
};
