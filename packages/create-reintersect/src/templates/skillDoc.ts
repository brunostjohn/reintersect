import type { ProjectPlan } from "#types";
import { DOCS_POINTER, sandboxSection } from "./agentGuide";
import { projectCommands } from "./commands";
import { sourceDirectory } from "./layout";

export const SKILL_PATH = ".agents/skills/reintersect-app/SKILL.md";

const FRONTMATTER = `---
name: reintersect-app
description: Builds and changes this Reintersect app with the Reintersect SDK. Use when adding or editing blocks, actions, references, events, slash commands, message actions, routes, env, install config or tests in this project, or when reintersect check, a test or a deploy fails.
---`;

const promiseFamily = `## Schemas and handlers

- Schemas: any Standard Schema with JSON Schema support works. This project uses the library in \`schemas.ts\`; Zod 4.2+, ArkType and Valibot wrapped in \`toStandardJsonSchema()\` are all accepted.
- Block state schemas must not transform values (no defaults that rewrite, no pipes): state is stored as JSON.
- Slash command options are one object schema from your library (\`TaskOptions\` in \`schemas.ts\`). Every option needs a description. A union of string literals is a choice; give each value a \`title\` for its label. Mark member, circle and app object options with \`member()\`, \`circle()\` or \`appObject(kind)\` from \`@reintersect/sdk/app\` (Zod and ArkType), or with \`v.metadata(memberOption)\` in Valibot. ArkType sorts the keys of an object schema, so use a record of schemas, one per option, when the order matters.
- Handlers are plain functions or \`async\` functions. Return values; throw only for bugs. A command or message action that reports stages can be an \`async function*\`: each \`yield\` updates the posted answer.
- Secrets: \`secret()\` in \`env\` gives a \`Secret\`. Call \`.reveal()\` only where the value goes to another API.

## Testing

Use the Promise kit from \`@reintersect/sdk/testing\`. It sends signed deliveries through the app's real router and checks every rendered tree.

\`\`\`ts
const host = createTestHost(app, { config: { project: "Website" }, env: { TASKS_URL: "https://tasks.example.com" } });
const block = await host.insert(TaskBlock, { id: "TASK-2", title: "Review the pricing page" });
const result = await host.press(block, "Start");
expect(result.state).toEqual({ status: "doing" });
\`\`\`

Other host methods: \`act(block, "move", args)\`, \`vote\`, \`tallies\`, \`resolveReference(url)\`, \`searchReferences(kind, query)\`, \`runCommand(name, options)\`, \`runMessageAction(id, message, { context })\`, \`emit(event, data)\`, \`expectPushed(operation)\`, \`as(testViewer("Ada"))\` and \`advance(duration)\` for time. A deferred answer arrives after \`settle()\` as an \`invocations.respond\` push. \`settle()\` also runs a streamed answer to the end, and \`answersOf(interactionToken)\` lists every answer it sent.`;

const effectFamily = `## Schemas and handlers

- Import every piece from \`@reintersect/sdk/effect/app\` and describe data with Effect \`Schema\`. Never mix in \`@reintersect/sdk/app\` pieces.
- Handlers are generators: \`function* ({ args, state }) { const tasks = yield* Tasks; ... }\`. Never pass an \`Effect.fn\`: it hides the handler's context (check warns with \`effect-fn-handler\`).
- Services come from Layers. Pieces yield services; \`provide(app, Layer)\` in \`app.ts\` supplies them, and \`ReintersectApp.layer(app)\` mounts the app on \`HttpLayerRouter\`.
- Slash command options are a \`Schema.Struct\` with a \`description\` annotation on each field. \`member()\`, \`circle()\`, \`appObject(kind)\` and \`choice({ value: "Label" })\` come from \`@reintersect/sdk/effect/app\`.
- A command or message action can return a \`Stream\` of answers; each element updates the posted answer.
- Failure types are inferred; there is nothing to declare. Any failure a handler doesn't handle answers \`handler_failed\`, so turn the ones a member should see into a \`notice\` or \`fieldErrors\` result with \`Effect.catchTag\`.
- Secrets: \`secret()\` in \`env\` gives a \`Redacted<string>\`; read it with \`Redacted.value\` only where it goes to another API.

## Testing

Use \`@effect/vitest\` with \`makeTestHost\` from \`@reintersect/sdk/effect/testing\`. Deliveries run in the test fiber, so \`TestClock\` drives time and failures compare as \`Exit\` values.

\`\`\`ts
it.scoped("starts a task", () =>
  Effect.gen(function* () {
    const host = yield* makeTestHost(app, { config: { project: "Website" } });

    const block = yield* host.insert(TaskBlock, { id: "TASK-2", title: "Review the pricing page" });
    const result = yield* host.press(block, "Start");

    expect(result.state).toEqual({ status: "doing" });
  }),
);
\`\`\`

A deferred command or message action answers with \`yield* host.settle\` and shows up in \`host.pushesOf("invocations.respond")\`.

To swap a service in a test, pass \`provide(appWithoutServices, TestLayer)\` to \`makeTestHost\`. \`ReintersectTestHost.layer(app)\` gives the same host as a layer.`;

export const skillDoc = (plan: ProjectPlan) => {
  const commands = projectCommands(plan.packageManager.name);
  const source = sourceDirectory(plan.stack);

  return `${FRONTMATTER}

# Reintersect app

This project is a Reintersect app. It adds blocks (interactive cards in conversations), references (rich previews of links), slash commands and message actions to Reintersect through \`@reintersect/sdk\`. The app lives in \`${source}/\` and is exported from \`${source}/app.ts\`.

${DOCS_POINTER}

## Rules

| Area | Do | Never |
|---|---|---|
| Export | \`export const app = createReintersectApp({ ... }).addBlock(...)\` | \`export default\` the app, or export a second app |
| Composition | Define pieces with \`defineBlock\`, \`defineAction\`, \`defineReference\`, \`defineEvent\`, \`defineCommand\`, \`defineMessageAction\`, \`defineRoute\`, then add each with \`.addBlock\`, \`.addReference\`, \`.addEvent\`, \`.addCommand\`, \`.addMessageAction\`, \`.addRoute\` | Render or insert a block the app never added |
| Answers | Commands and message actions return \`{ visibility: "public" \\| "private", content, block, notice }\`, a notice alone, or \`defer(task)\` when the work takes more than a few seconds; only the member who ran it sees the app thinking unless you pass \`defer(task, { visibility: "public" })\`, and the answer keeps its own \`visibility\` | Leave out \`visibility\` when there is content or a block, or defer publicly before a private answer |
| Context | A message action declares \`context: "message" \\| "thread" \\| "conversation"\` and switches on \`context.level\`, because installs on an older version still send the narrower level | Ask for more context than the action uses: wider context makes every workspace re-consent |
| Views | Only components from \`@reintersect/sdk/components\` | HTML tags, \`className\`, \`style\`, colours, pixel sizes, fonts |
| Meaning | Structure, numbers, states and intent: \`Header\`, \`Section\`, \`Actions\`, \`Footer\`, \`<Metric value={0.08} format="percent" />\` (percents are fractions, so 0.08 is 8%), \`Status state\`, and \`destructive: true\` on an action | Spacing, emphasis, size and colour: Reintersect owns them, along with theme, dark mode and narrow widths |
| Summary | Every \`<Block summary>\` says what the block shows in one sentence, at most 280 characters | An empty or generic summary: agents and notifications read it |
| Buttons | \`<Button action={actions.move.with({ ... })} />\` in the block's one \`Actions\`, which comes after the body and before the \`Footer\`. The first button that isn't destructive is the primary one, so put the main action first. Also \`type="link" href\`, \`type="copy" copy\` and \`type="toggle" section\`; a \`Form\` takes \`submitLabel\` and adds its own submit button | More than 5 buttons in one \`Actions\`; a destructive action without \`confirm\`; buttons anywhere but \`Actions\` or a \`Row\` |
| State | Declare \`state\` and \`initialState\`; actions return \`{ state }\` (a shallow merge), \`notice\`, \`fieldErrors\` or \`final\` | Keep block state in module variables |
| Scopes | Declare the scopes each piece uses, for example \`scopes: ["blocks:write"]\` | Ask for scopes you don't use: widening scopes makes every workspace re-consent |
| Env | Declare \`env\` once in \`createReintersectApp\` and pass the same object to pieces that read it | Render, log, return or store a secret |
| Install config | \`installConfig\` on the app, \`config: InstallConfig\` on pieces that read it | Read per-workspace settings from env |
| App icon | \`icon: "./icon.png"\` in \`createReintersectApp\`: a square PNG, JPEG, GIF, WebP or AVIF file in this project, 1 MB or smaller. When asked for an icon, make the image file yourself (draw or generate it) and point \`icon\` at it. \`reintersect deploy\` uploads it. A preview shows it in the playground; installs see it once that version is published to production, and from then on the code owns the icon | A Lucide icon name (those are for blocks, message actions and components), an SVG, a URL, or telling the member to upload the icon in Settings |

${plan.stack.template === "effect" ? effectFamily : promiseFamily}

## Workflow

1. Change the code in \`${source}/\`.
2. Cover the change with a test next to the code.
3. Run \`${commands.test}\`, \`${commands.typecheck}\` and \`${commands.check}\`. \`reintersect check\` renders every block with sample props and checks patterns, scopes, icons, the app icon file and the export. It runs the full validator when you're signed in, and the SDK's structure rules otherwise.
4. Try it with \`${commands.dev}\`. It prints a playground link and sends real deliveries to your local code. Sign in first with \`${commands.login}\`. In a Reintersect sandbox, skip this step and follow the next section.

${sandboxSection(commands, plan.stack.template)}

## When check fails

| Finding | Fix |
|---|---|
| \`default-export\` | Export the app as \`export const app\` |
| \`jsx-block-unregistered\` | A view or reply renders a block the app doesn't add: add it with \`.addBlock\` where you create the app |
| \`block-tree-invalid\`, \`block-render-failed\` | Use catalog components only, keep text and button counts within limits |
| \`reference-search-unmatched\` | Give the reference a pattern that matches the URLs its search returns |
| \`pattern-host-unclaimed\` | List every pattern host in the app's \`domains\`, and verify it before sharing the app by link |
| \`schema-json-failed\` | Describe the value in JSON Schema: a \`jsonSchema\` annotation in Effect Schema, a \`toJsonSchema\` fallback in an ArkType \`scope\` |
| \`access-widened\` | Expected when you add scopes or hosts: workspaces must approve again |
| \`app-icon-missing\`, \`app-icon-empty\`, \`app-icon-too-large\`, \`app-icon-unsupported-type\` | Point \`icon\` at an image file in the project that is a PNG, JPEG, GIF, WebP or AVIF of 1 MB or less |
`;
};
