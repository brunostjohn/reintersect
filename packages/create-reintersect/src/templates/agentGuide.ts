import type { Template } from "#types";
import type { ProjectCommands } from "./commands";
import { DOCS_BASE_URL, docsPage } from "#docs";

export const DOCS_POINTER = `Look things up in the docs at ${DOCS_BASE_URL}. As an agent, read ${docsPage("llms.txt")}: it's the SDK and API reference for agents.`;

const hostedSteps = (commands: ProjectCommands) => `1. \`${commands.sandboxCheck}\` checks the app.
2. \`${commands.sandboxBuild}\` bundles it.
3. \`${commands.sandboxDeploy}\` deploys a preview.`;

const selfHostedSteps = (
  commands: ProjectCommands,
) => `1. \`${commands.sandboxCheck}\` checks the app.
2. \`${commands.sandboxDeploy}\` deploys a preview.

This app runs on its own server, so a preview sends deliveries to the \`endpoint\` in its app file. Deploy that server first: a preview can't answer until the endpoint is reachable.`;

export const sandboxSection = (
  commands: ProjectCommands,
  template: Template,
) => `## In a Reintersect sandbox

Reintersect's own agent, Claude Code and Codex can run inside a Reintersect sandbox. The sandbox sets \`REINTERSECT_API_KEY\` and \`REINTERSECT_BASE_URL\` for you. The key is a placeholder that the sandbox swaps for a short-lived build token. Don't change or unset either variable.

When \`REINTERSECT_API_KEY\` is already set, don't run \`${commands.login}\` or \`${commands.dev}\`. Run these instead:

${template === "hosted" ? hostedSteps(commands) : selfHostedSteps(commands)}

The preview deploy prints JSON. Its \`version.appId\` and \`version.id\` identify the preview. A preview only reaches the member's own development install. Always deploy with \`--preview\`. Publishing to production is a workspace admin's job, never yours.

Inside Reintersect, test the preview with your \`TryAppPreview\` tool and show it to the member with \`ShowAppPreview\`. If you have a browser tool, open the playground link it returns in the sandbox browser to look at the blocks. If that page asks you to sign in, stop there: never sign in or ask the member for a code or password. Only when the member wants it published, ask an admin to publish it with \`ProposeAppPublish\`.

The sandbox doesn't last, so the app's source lives in a repository:

- When the app has a repository and no folder here, call \`CloneHostedRepository\` with its \`repositoryId\`, then work in the folder it returns. It installs the project from \`reintersect.toml\`; when its \`setup\` failed, fix what the output says before you go on. Never rebuild an app that has a repository.
- When the folder exists, work in that folder, after \`PullHostedRepository\` if you didn't just clone it.
- After the first preview the member keeps, call \`CreateHostedRepository\` with \`kind\` \`AppSource\`, the \`appId\` and the project folder as \`path\`. It links the app, makes the first push and adds a \`reintersect.toml\` if the folder has none. Never create a second repository for an app.
- After each later preview the member keeps, call \`PushHostedRepository\`. It fast-forwards the default branch and never forces.
- When a push is refused with \`branch-moved\`, call \`PullHostedRepository\`, then push again. If the pull answers \`diverged\`, rebase onto \`origin/<branch>\` in the clone first. With \`protected-branch\` or \`workflows-permission\`, open the repository with \`OpenRepository\` and submit the change as a pull request.

The scaffold writes \`reintersect.toml\`, which tells a Reintersect sandbox how to install the project. Keep it: when you change the package manager or tooling, update it, never delete it.`;
