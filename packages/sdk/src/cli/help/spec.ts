import type { CommandHelp, FlagHelp } from "./types";
import { REINTERSECT_APP_LOGS_MAX } from "@reintersect/api/apps";
import { LOGS_PAGE_SIZE } from "#cli/constants";

const ENTRY: FlagHelp = {
  value: "<file>",
  description: "The file that exports your app, if it isn't src/app.ts.",
};

const APP: FlagHelp = {
  value: "<id>",
  description: "Your app's id. Defaults to REINTERSECT_APP_ID.",
};

const json = (description: string): FlagHelp => ({ description });

export const COMMAND_HELP: Readonly<Record<string, CommandHelp>> = {
  "": {
    summary: "Develop and deploy Reintersect apps.",
    groups: [
      { title: "Develop", commands: ["dev", "check", "build"] },
      { title: "Ship", commands: ["deploy", "logs"] },
      { title: "Configure", commands: ["env"] },
      { title: "Account", commands: ["login", "logout", "whoami"] },
    ],
    examples: ["reintersect login", "reintersect dev", "reintersect deploy --preview"],
  },
  dev: {
    summary: "Run your app locally with live deliveries from Reintersect.",
    details: [
      "Rebuilds when you save and prints a playground link for your dev app.",
      "Local environment values come from .dev.vars.",
    ],
    flags: {
      entry: ENTRY,
      port: {
        value: "<port>",
        description: "Port for a self-hosted app's local server. Defaults to any free port.",
      },
    },
    examples: ["reintersect dev", "reintersect dev --port 3000"],
  },
  check: {
    summary: "Check your app for problems before you deploy it.",
    details: ["Renders every block with sample props and reports what Reintersect would reject."],
    flags: {
      app: {
        value: "<id>",
        description:
          "Compare access with this app's published version. Defaults to REINTERSECT_APP_ID.",
      },
      entry: ENTRY,
      json: json("Print the findings as JSON."),
    },
    examples: ["reintersect check", "reintersect check --app app_123"],
  },
  build: {
    summary: "Bundle your app into .reintersect/build.",
    flags: {
      target: {
        description:
          "workerd for Reintersect hosting, node for your own server. Defaults to workerd.",
      },
      entry: ENTRY,
      json: json("Print the result as JSON."),
    },
    examples: ["reintersect build", "reintersect build --target node"],
  },
  deploy: {
    summary: "Publish a new version of your app.",
    details: [
      "Deploys to production unless you pass --preview.",
      "With --preview and no app id, it deploys to your personal dev app.",
      "When your app sets icon, it uploads that image file with the version.",
    ],
    flags: {
      app: { value: "<id>", description: "The app to deploy. Defaults to REINTERSECT_APP_ID." },
      preview: { description: "Deploy a preview version instead of production." },
      entry: ENTRY,
      json: json("Print the new version as JSON."),
    },
    examples: [
      "reintersect deploy --app app_123",
      "reintersect deploy --app app_123 --preview",
      "reintersect deploy --preview",
    ],
  },
  logs: {
    summary: "Show your hosted app's runtime logs.",
    flags: {
      app: APP,
      follow: { description: "Keep printing new logs until you press Ctrl+C." },
      limit: {
        value: "<n>",
        description: `How many entries to show, from 1 to ${REINTERSECT_APP_LOGS_MAX}. Defaults to ${LOGS_PAGE_SIZE}.`,
      },
      json: json("Print one JSON object per entry."),
    },
    examples: ["reintersect logs --app app_123", "reintersect logs --app app_123 --follow"],
  },
  env: {
    summary: "Manage your app's environment variables.",
    groups: [{ title: "Commands", commands: ["ls", "set", "rm"] }],
    examples: [
      "reintersect env ls --app app_123",
      "reintersect env set API_TOKEN --app app_123",
      "reintersect env rm API_TOKEN --app app_123",
    ],
  },
  "env ls": {
    summary: "List your app's environment variables without their values.",
    flags: {
      app: APP,
      target: { description: "Only list the variables for previews or for production." },
      json: json("Print the rows as JSON."),
    },
    examples: ["reintersect env ls --app app_123", "reintersect env ls --target preview --json"],
  },
  "env set": {
    summary: "Set a variable from a prompt or stdin.",
    details: [
      "Values are secret unless you pass --plain.",
      "Changing a production value redeploys your hosted app.",
    ],
    arguments: { KEY: "The variable's name, such as API_TOKEN." },
    flags: {
      app: APP,
      preview: { description: "Set it for previews instead of production." },
      plain: { description: "Mark the value as plain instead of secret." },
    },
    examples: [
      "reintersect env set API_TOKEN --app app_123",
      'printf %s "$TOKEN" | reintersect env set API_TOKEN --app app_123',
      "reintersect env set LOG_LEVEL --plain --preview",
    ],
  },
  "env rm": {
    summary: "Remove a variable.",
    arguments: { KEY: "The variable's name." },
    flags: {
      app: APP,
      preview: { description: "Remove it from previews instead of production." },
    },
    examples: ["reintersect env rm API_TOKEN --app app_123"],
  },
  login: {
    summary: "Sign in to Reintersect in your browser.",
    details: ["In CI, set REINTERSECT_API_KEY instead of signing in."],
    examples: ["reintersect login"],
  },
  logout: {
    summary: "Sign out on this computer.",
    details: [
      "The saved key keeps working until you revoke it in Settings → Developer → API keys.",
    ],
    examples: ["reintersect logout"],
  },
  whoami: {
    summary: "Show who you're signed in as.",
    flags: { json: json("Print the session as JSON.") },
    examples: ["reintersect whoami", "reintersect whoami --json"],
  },
};
