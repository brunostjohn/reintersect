interface ScanRoot {
  readonly root: string;
  readonly exclude: ReadonlyArray<RegExp>;
}

const TESTS = [
  "**/*.test.ts",
  "**/*.spec.ts",
  "**/*.test.svelte.ts",
  "**/*.test-state.svelte.ts",
  "**/*.test.svelte",
  "**/*.d.ts",
];

const STORIES = ["**/*.stories.svelte", "**/*.stories.ts", "**/*Story*.svelte", "**/story*.ts"];

export const globToRegExp = (glob: string) =>
  new RegExp(
    `^${glob
      .split(/(\*\*\/|\/\*\*$|\*\*|\*)/)
      .map((part) => {
        if (part === "**/") return "(?:.*/)?";
        if (part === "/**") return "(?:/.*)?";
        if (part === "**") return ".*";
        if (part === "*") return "[^/]*";

        return part.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("")}$`,
  );

const scanRoot = (root: string, globs: ReadonlyArray<string>): ScanRoot => ({
  root,
  exclude: [...globs, ...TESTS, ...STORIES].map(globToRegExp),
});

export const SCAN_ROOTS: ReadonlyArray<ScanRoot> = [
  scanRoot("apps/dashboard/src", [
    "lib/devtools/**",
    "**/*Playground*.svelte",
    "**/*Fixtures.ts",
    "**/storyZero.ts",
    "**/.storybook/**",
  ]),
  scanRoot("packages/tiptap-svelte/src", ["stories/**", "**/harness*/**", "**/*Fixtures.ts"]),
  scanRoot("packages/ui/src/lib", [
    "components/prompt-kit-blocks/**",
    "components/prompt-kit-primitives/**",
    "components/code-preview/**",
    "**/Example*",
    "**/Example*/**",
    "**/*.json",
  ]),
  scanRoot("packages/recap-svelte/src", ["**/*Playground*.svelte", "**/*Fixtures.ts"]),
  scanRoot("packages/connect-svelte/src", ["**/*Playground*.svelte", "**/*Fixtures.ts"]),
  scanRoot("apps/shared/src", ["**/*Fixture.ts"]),
];

export const REFERENCE_ONLY_FILES: ReadonlyArray<string> = [
  "apps/dashboard/vite.config.ts",
  "apps/background-jobs/src/notifications/pollClosed.ts",
  "apps/background-jobs/src/notifications/connectConversionReminder.ts",
  "apps/background-jobs/src/notifications/connectCallContent.ts",
  "apps/background-jobs/src/notifications/connectCallStarted.ts",
  "apps/background-jobs/src/notifications/connectCallSummaryReady.ts",
  "apps/background-jobs/src/notifications/workspaceIntegrationNeedsReconnect.ts",
  "apps/background-jobs/src/ai/agentError.ts",
  "apps/background-jobs/src/ai/agentErrorCards.ts",
  "apps/background-jobs/src/ai/harness/harnessAccountLabel.ts",
  "apps/backend/src/connect/slackCommandReplies.ts",
  "apps/backend/src/connect/slackCopy.ts",
  "apps/backend/src/connect/discord/notices.ts",
  "apps/backend/src/connect/discord/commandReplies.ts",
  "apps/backend/scripts/registerDiscordConnectCommands.ts",
  "apps/backend/src/chatImport/slack/partnerInvites.ts",
  "apps/background-jobs/src/connect/slack/resolutionMessage.ts",
  "apps/background-jobs/src/connect/discord/names.ts",
  "apps/background-jobs/src/connect/discord/cards.ts",
  "apps/background-jobs/src/connect/discord/calls.ts",
  "apps/background-jobs/src/connect/discord/summaryCard.ts",
  "apps/background-jobs/src/connect/discord/notices.ts",
  "apps/background-jobs/src/connect/discord/files.ts",
  "apps/background-jobs/src/chatImport/promotionContent.ts",
];

export const isScanned = (root: ScanRoot, relative: string) =>
  (relative.endsWith(".svelte") || relative.endsWith(".ts")) &&
  !root.exclude.some((pattern) => pattern.test(relative));

export const isWithin = (file: string, prefixes: ReadonlyArray<string>) =>
  prefixes.length === 0 ||
  prefixes.some((prefix) => file === prefix || file.startsWith(`${prefix.replace(/\/$/, "")}/`));
