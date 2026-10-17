import type { ProjectPlan, Template } from "#types";
import { Match } from "effect";
import { DOCS_POINTER, sandboxSection } from "./agentGuide";
import { projectCommands } from "./commands";
import { NEXT_ROUTE_PATH, sourceDirectory } from "./layout";
import { SKILL_PATH } from "./skillDoc";

const hostingLine = (template: Template) =>
  Match.value(template).pipe(
    Match.when(
      "hosted",
      () => "Reintersect hosts this app on Workers: `reintersect deploy` uploads it.",
    ),
    Match.when(
      "next",
      () =>
        `The catch-all Next.js route \`${NEXT_ROUTE_PATH}\` hands everything under \`/api\` to the app: deliveries at \`/api/reintersect\`, app routes and \`/api/mcp\`. Keep other Next.js routes out of \`src/app/api\`. Deploy the Next.js app yourself and keep \`endpoint\` in \`src/reintersect/app.ts\` pointing at it. The project's JSX is Reintersect JSX: start any React page or component you add with \`/** @jsxImportSource react */\`.`,
    ),
    Match.when(
      "hono-bun",
      () =>
        "A Hono server on Bun (`src/server.ts`) mounts the app under `/api`; deploy it yourself and keep `endpoint` in `src/app.ts` pointing at it.",
    ),
    Match.when(
      "effect",
      () =>
        "`src/server.ts` mounts the app on an Effect `HttpLayerRouter` with `ReintersectApp.layer(app)`; deploy it yourself and keep `endpoint` in `src/app.ts` pointing at it.",
    ),
    Match.exhaustive,
  );

export const agentsDoc = (plan: ProjectPlan) => {
  const commands = projectCommands(plan.packageManager.name);
  const source = sourceDirectory(plan.stack);

  return `# AGENTS.md

${plan.name.title} is a Reintersect app built with \`@reintersect/sdk\`. It adds a Task block, task links, a \`/task\` slash command and a File as a task message action to Reintersect.

## Start here

- Read \`${SKILL_PATH}\` before you change anything in \`${source}/\`. It holds the SDK rules for this project.
- The app is composed in \`${source}/app.ts\` and exported as \`export const app\`. Reintersect tooling imports that name; never add a default export.
- The app's icon is an image file in this project: set \`icon: "./icon.png"\` in \`createReintersectApp\` and \`reintersect deploy\` uploads it. It goes live with the next production version and replaces any icon uploaded in Settings.
- ${hostingLine(plan.stack.template)}
- ${DOCS_POINTER}

## Commands

| Task | Command |
|---|---|
| Install dependencies | \`${commands.install}\` |
| Sign in to Reintersect | \`${commands.login}\` |
| Run with live deliveries from Reintersect | \`${commands.dev}\` |
| Test | \`${commands.test}\` |
| Typecheck | \`${commands.typecheck}\` |
| Check the app the way a deploy does | \`${commands.check}\` |
| Deploy | \`${commands.deploy}\` |

${sandboxSection(commands, plan.stack.template)}

## Before you finish

Run test, typecheck and check. All three must pass. Pushes to \`main\` deploy to production through \`.github/workflows/reintersect.yml\`; pull requests get a preview.
`;
};
