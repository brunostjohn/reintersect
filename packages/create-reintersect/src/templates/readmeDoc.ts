import type { ProjectPlan, Stack } from "#types";
import { Match } from "effect";
import { commandText, runScriptCommand } from "#packageManager";
import { projectCommands } from "./commands";
import {
  DELIVERY_PATH,
  endpointOf,
  NEXT_ROUTE_PATH,
  sourceDirectory,
  TASK_LINK_EXAMPLE,
} from "./layout";
import { SKILL_PATH } from "./skillDoc";

const serverNote = (plan: ProjectPlan) => {
  const run = (script: string) => commandText(runScriptCommand(plan.packageManager.name, script));

  return Match.value(plan.stack.template).pipe(
    Match.when(
      "next",
      () =>
        `\`${run("dev:next")}\` runs the Next.js app. The project's JSX is Reintersect JSX, so start any React page or component you add with \`/** @jsxImportSource react */\`.`,
    ),
    Match.when("hono-bun", () => `\`${run("dev:server")}\` runs the Hono server on Bun.`),
    Match.orElse(
      () =>
        `\`${run("build")}\` then \`${run("start")}\` runs the server on port 3000; set \`PORT\` to change it.`,
    ),
  );
};

const hostingSection = (plan: ProjectPlan) =>
  plan.stack.template === "hosted"
    ? `## Hosting

Reintersect runs this app for you. \`reintersect deploy\` uploads it, and you set production env values with \`${projectCommands(plan.packageManager.name).envSet} TASKS_URL\`.`
    : `## Hosting

You run this app on your own server. ${serverNote(plan)} Reintersect sends deliveries to \`endpoint\` in \`${sourceDirectory(plan.stack)}/app.ts\`, currently \`${endpointOf(plan.name)}\`. Change it to your deployed URL ending in \`${DELIVERY_PATH}\` before you deploy.

Set these on your server (see \`.env.example\`): \`REINTERSECT_APP_CLIENT_ID\` and \`REINTERSECT_APP_CLIENT_SECRET\` from Settings → Developer → Apps, \`REINTERSECT_APP_SIGNING_SECRET\` to verify deliveries, and the app's own env such as \`TASKS_URL\`.`;

const layoutRows = (stack: Stack) => {
  const source = sourceDirectory(stack);
  const mounts = Match.value(stack.template).pipe(
    Match.when("next", () => [
      `| \`${NEXT_ROUTE_PATH}\` | Catch-all Next.js route that hands everything under \`/api\` to the app |`,
    ]),
    Match.when("hono-bun", () => ["| `src/server.ts` | Hono server on Bun that mounts the app |"]),
    Match.when("effect", () => [
      "| `src/server.ts` | Node server that mounts the app on `HttpLayerRouter` |",
    ]),
    Match.orElse(() => []),
  );

  return [
    `| \`${source}/app.ts\` | Composes the app: \`export const app = createReintersectApp(...)\` |`,
    `| \`${source}/taskBlock.tsx\` | The Task block and its \`move\` action |`,
    `| \`${source}/taskReference.ts\` | Task links: resolve and search |`,
    `| \`${source}/taskCommand.tsx\` | The \`/task\` slash command: adds a task and answers with a Task block |`,
    `| \`${source}/fileAsTask.tsx\` | The File as a task message action: reads the conversation and answers privately, later |`,
    `| \`${source}/tasks.ts\` | Sample tasks; replace with calls to your tracker |`,
    `| \`${source}/schemas.ts\` | Props, state, args, env and install config schemas |`,
    `| \`${source}/app.test.ts\` | Tests with the Reintersect testing kit |`,
    ...mounts,
  ].join("\n");
};

export const readmeDoc = (plan: ProjectPlan) => {
  const commands = projectCommands(plan.packageManager.name);

  return `# ${plan.name.title}

A Reintersect app made with \`create-reintersect\`. It adds a Task block with a button that moves the task along, and turns links like \`${TASK_LINK_EXAMPLE}\` into task previews you can also search for. In chat, \`/task\` adds a task and shares it as a block, and **File as a task** on any message turns the conversation into a task.

## Get started

\`\`\`sh
${commands.install}
${commands.login}
${commands.dev}
\`\`\`

\`dev\` creates your personal dev app, prints a playground link and sends deliveries from Reintersect to the code on your machine. Local env values go in \`.dev.vars\`.

## What's inside

| File | What it does |
|---|---|
${layoutRows(plan.stack)}

## Develop

- \`${commands.test}\` runs the tests.
- \`${commands.typecheck}\` checks types.
- \`${commands.check}\` checks the app the way a deploy does.

Each workspace that installs the app fills in its install config (\`project\`). \`TASKS_URL\` is an app env value with a default.

${hostingSection(plan)}

## Deploy from GitHub

\`.github/workflows/reintersect.yml\` deploys with \`reintersect/deploy@v1\` and GitHub OIDC, so the repository needs no secrets:

1. Create the app in Reintersect under Settings → Developer → Apps.
2. Under Deploy from GitHub, trust this repository.
3. Add a repository variable \`REINTERSECT_APP_ID\` with the app's id.

Pull requests get a preview and a comment with its playground link. Pushes to \`main\` deploy to production.

## Coding agents

\`AGENTS.md\` and \`${SKILL_PATH}\` teach coding agents how to build this app with the SDK.
`;
};
