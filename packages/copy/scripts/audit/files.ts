interface ScanRoot {
  readonly root: string;
  readonly exclude: ReadonlyArray<RegExp>;
  readonly storybookHelpers: ReadonlyArray<RegExp>;
}

const TESTS = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.spec.ts",
  "**/*.spec.tsx",
  "**/*.test.svelte.ts",
  "**/*.test-state.svelte.ts",
  "**/*.test.svelte",
  "**/*.d.ts",
];

const STORIES = ["**/*.stories.svelte", "**/*.stories.ts", "**/*.stories.tsx"];

const STORYBOOK_HELPERS = ["**/*Story*.svelte", "**/*Story*.tsx", "**/story*.ts", "**/story*.tsx"];

const STORIES_FEATURE = [
  "svelte/nodes/story/**",
  "svelte/editor/editorExtensions/story/**",
  "svelte/editor/ui/storyBubbleMenu/**",
  "svelte/nodes/referenceBlock/bodies/ReintersectStoryBody.svelte",
  "svelte/nodes/externalReference/ReintersectStoryCard.svelte",
  "lib/components/stories/**",
  "routes/(app)/stories/**",
  "lib/publicLinks/story/**",
  "lib/og/PublicLinkOgStory.svelte",
];

const STORIES_FEATURE_STORYBOOK = ["**/*Harness.svelte", "**/*Fixtures.ts"];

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

const STORIES_FEATURE_PATTERNS = STORIES_FEATURE.map(globToRegExp);

const STORIES_FEATURE_STORYBOOK_PATTERNS = STORIES_FEATURE_STORYBOOK.map(globToRegExp);

const scanRoot = (root: string, globs: ReadonlyArray<string>): ScanRoot => ({
  root,
  exclude: [...globs, ...TESTS, ...STORIES].map(globToRegExp),
  storybookHelpers: STORYBOOK_HELPERS.map(globToRegExp),
});

const isStoriesFeatureSource = (relative: string) =>
  STORIES_FEATURE_PATTERNS.some((pattern) => pattern.test(relative)) &&
  !STORIES_FEATURE_STORYBOOK_PATTERNS.some((pattern) => pattern.test(relative));

const isStorybookHelper = (root: ScanRoot, relative: string) =>
  root.storybookHelpers.some((pattern) => pattern.test(relative)) &&
  !isStoriesFeatureSource(relative);

export const SCAN_ROOTS: ReadonlyArray<ScanRoot> = [
  scanRoot("apps/mobile/app", []),
  scanRoot("apps/mobile/components", ["**/*Fixtures.ts", "**/*Fixtures.tsx"]),
  scanRoot("apps/mobile/hooks", []),
  scanRoot("apps/mobile/lib", ["emoji/data.ts", "**/*Fixtures.ts"]),
  scanRoot("apps/mobile/widgets", []),
  scanRoot("apps/dashboard/src", [
    "lib/devtools/**",
    "**/*Playground*.svelte",
    "**/*Fixtures.ts",
    "**/storyZero.ts",
    "**/.storybook/**",
  ]),
  scanRoot("packages/tiptap-svelte/src", ["stories/**", "**/harness*/**", "**/*Fixtures.ts"]),
  scanRoot("packages/tiptap/src/isomorphic/blockUiView", []),
  scanRoot("packages/tiptap/src/react-native", ["**/*Fixtures.ts"]),
  scanRoot("packages/ui-react-native/components", []),
  scanRoot("packages/ui-react-native/constants", []),
  scanRoot("packages/ui-react-native/hooks", []),
  scanRoot("packages/ui-react-native/lib", []),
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
  scanRoot("packages/agent-markdown-svelte/src", []),
  scanRoot("packages/passport-svelte/src", ["**/*Playground*.svelte", "**/*Fixtures.ts"]),
];

export const REFERENCE_ONLY_FILES: ReadonlyArray<string> = [
  "apps/backend/src/publicLinks/snapshot/chat.ts",
  "apps/backend/src/publicLinks/snapshot/chatBody.ts",
  "apps/backend/src/publicLinks/snapshot/chatMedia.ts",
  "apps/backend/src/publicLinks/snapshot/chatSteps.ts",
  "apps/dashboard/vite.config.ts",
  "apps/background-jobs/src/notifications/pollClosed.ts",
  "apps/background-jobs/src/notifications/connectConversionReminder.ts",
  "apps/background-jobs/src/notifications/connectCallContent.ts",
  "apps/background-jobs/src/notifications/connectCallStarted.ts",
  "apps/background-jobs/src/notifications/connectCallSummaryReady.ts",
  "apps/background-jobs/src/notifications/workspaceIntegrationNeedsReconnect.ts",
  "apps/background-jobs/src/activity/signals/integrations.ts",
  "apps/background-jobs/src/notifications/newDirectMessage.ts",
  "apps/background-jobs/src/notifications/callRinging.ts",
  "apps/background-jobs/src/notifications/callMissed.ts",
  "apps/background-jobs/src/notifications/meetingVoicesUnlabeled.ts",
  "apps/background-jobs/src/calls/recapEmail.ts",
  "apps/background-jobs/src/connect/calls/source.ts",
  "apps/background-jobs/src/jobs/meilisearch/callSummaryDocuments.ts",
  "apps/background-jobs/src/ai/agentError.ts",
  "apps/background-jobs/src/ai/agentErrorCards.ts",
  "apps/background-jobs/src/ai/harness/harnessAccountLabel.ts",
  "apps/background-jobs/src/ai/tools/readCapabilityGuide.ts",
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
  "apps/background-jobs/src/connect/discord/inboundKinds.ts",
  "apps/background-jobs/src/connect/slack/content.ts",
  "apps/background-jobs/src/connect/slack/files.ts",
  "apps/background-jobs/src/connect/chat/standInInbound.ts",
  "apps/background-jobs/src/connect/chat/standIns.ts",
  "apps/background-jobs/src/connect/chat/standInClip.ts",
  "apps/background-jobs/src/connect/chat/standInRepair.ts",
  "apps/background-jobs/src/chatImport/promotionContent.ts",
  "apps/background-jobs/src/chatImport/chat/document.ts",
  "apps/background-jobs/src/notifications/circleChat/inlineReply.ts",
  "apps/background-jobs/src/notifications/circleChat/messageMention.ts",
  "apps/background-jobs/src/notifications/circleChat/waitingOnYou.ts",
  "apps/background-jobs/src/notifications/circleChat/loopChangesContent.ts",
  "apps/background-jobs/src/circleChat/proactive/stuck.ts",
  "apps/background-jobs/src/notifications/agentToolApproval.ts",
  "apps/background-jobs/src/ai/tools/appBuilder/tryApproval.ts",
  "apps/background-jobs/src/notifications/agentChangesReady.ts",
  "apps/background-jobs/src/notifications/circleChat/agreed.ts",
  "apps/background-jobs/src/notifications/promiseDue.ts",
  "apps/background-jobs/src/notifications/moveRequested.ts",
  "apps/background-jobs/src/notifications/followUpDue.ts",
  "apps/background-jobs/src/notifications/dmAgentReplied.ts",
  "apps/background-jobs/src/notifications/conversationMovedFromDm.ts",
  "apps/background-jobs/src/home/briefTemplates.ts",
  "apps/background-jobs/src/notifications/integrationBlockNotifyContent.ts",
  "apps/background-jobs/src/notifications/appPublishRequested.ts",
  "apps/background-jobs/src/notifications/workspaceModelAccountLapsed.ts",
  "apps/background-jobs/src/notifications/storyContent.ts",
  "apps/background-jobs/src/notifications/storyThread.ts",
  "apps/background-jobs/src/circleAgent/visualReply/blockTrees.ts",
  "apps/background-jobs/src/circleAgent/copy.ts",
  "apps/background-jobs/src/circleAgent/unpromptedOverlap.ts",
];

export const isScanned = (root: ScanRoot, relative: string) =>
  (relative.endsWith(".svelte") || relative.endsWith(".ts") || relative.endsWith(".tsx")) &&
  !root.exclude.some((pattern) => pattern.test(relative)) &&
  !isStorybookHelper(root, relative);

export const isWithin = (file: string, prefixes: ReadonlyArray<string>) =>
  prefixes.length === 0 ||
  prefixes.some((prefix) => file === prefix || file.startsWith(`${prefix.replace(/\/$/, "")}/`));
