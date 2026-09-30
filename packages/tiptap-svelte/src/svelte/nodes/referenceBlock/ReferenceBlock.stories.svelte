<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    LINEAR_CYCLE_DETAILS,
    LINEAR_PROJECT_DETAILS,
    REINTERSECT_AGENT_CHAT_DETAILS,
    REINTERSECT_CALL_MESSAGE_DETAILS,
    REINTERSECT_CALL_MOMENT_DETAILS,
    REINTERSECT_CALL_ROW,
    REINTERSECT_CALL_SEGMENT_ROW,
    REINTERSECT_CONVERSATION_DETAILS,
    REINTERSECT_DECISION_DETAILS,
    WEB_DETAILS_FAILED,
    WEB_DETAILS_HERO,
    WEB_DETAILS_NO_IMAGE,
    WEB_DETAILS_THUMB,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import {
    GITHUB_STORY_FILE,
    GITHUB_STORY_ISSUE,
    GITHUB_STORY_JOB,
    GITHUB_STORY_PR,
    GITHUB_STORY_REPOSITORY,
    GITHUB_STORY_RUN,
  } from "#svelte/nodes/externalReference/GithubStoryFixtures.ts";
  import { referenceContextRow } from "#svelte/nodes/externalReference/referenceContextFixtures.ts";
  import { GRANOLA_STORY_NOTE } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { LINEAR_STORY_ISSUE } from "#svelte/nodes/externalReference/storyFixtures.ts";
  import ReferenceBlockStoryHarness from "./ReferenceBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Block",
    component: ReferenceBlockStoryHarness,
  });

  const RUNNING_JOB_INDEX = 9;

  const inProgressJob = (job: (typeof GITHUB_STORY_RUN.jobs)[number], index: number) => {
    if (index < RUNNING_JOB_INDEX) return job;
    if (index === RUNNING_JOB_INDEX) {
      return {
        ...job,
        status: "in_progress" as const,
        conclusion: null,
        startedAt: new Date(Date.now() - 40_000).toISOString(),
        completedAt: null,
        durationMs: null,
      };
    }

    return { ...job, status: "queued" as const, conclusion: null, durationMs: null };
  };

  const GITHUB_RUN_IN_PROGRESS = {
    ...GITHUB_STORY_RUN,
    status: "in_progress",
    conclusion: null,
    completedAt: null,
    startedAt: new Date(Date.now() - 95_000).toISOString(),
    jobs: GITHUB_STORY_RUN.jobs.map(inProgressJob),
  } as const;

  const ada = { name: "Ada Lovelace", image: null, email: "ada@reintersect.com" };
  const team = { emoji: "✨", name: "Product", slug: "product" };
  const conversationRow = {
    id: "post_1",
    commentCount: 4,
    currentDecisionId: null,
    author: {
      id: "member-ada",
      kind: "member",
      member: { id: "member-ada", userId: "user-ada", user: ada },
    },
    team,
  };
  const decisionRow = {
    id: "decision_1",
    postId: "post_1",
    titleText: "Ship chips first, blocks behind the paste menu.",
    participants: [{ role: "action_owner", member: { id: "member-ada", user: ada } }],
    post: { currentDecisionId: "decision_1", team },
  };
  const agentRow = {
    id: "conversation_1",
    title: "Plan the link cards",
    member: { user: ada },
    messageCount: 12,
    lastMessageAt: Date.now() - 3_600_000,
  };
</script>

<Story name="Loading" args={{ mode: "loading", details: LINEAR_STORY_ISSUE }} />
<Story name="Fetching" args={{ mode: "fetching", details: LINEAR_STORY_ISSUE }} />
<Story name="GitHub run in progress" args={{ mode: "ready", details: GITHUB_RUN_IN_PROGRESS }} />
<Story name="GitHub pull request" args={{ mode: "ready", details: GITHUB_STORY_PR }} />
<Story name="GitHub run" args={{ mode: "ready", details: GITHUB_STORY_RUN }} />
<Story name="GitHub job" args={{ mode: "ready", details: GITHUB_STORY_JOB }} />
<Story name="GitHub issue" args={{ mode: "ready", details: GITHUB_STORY_ISSUE }} />
<Story name="GitHub repository" args={{ mode: "ready", details: GITHUB_STORY_REPOSITORY }} />
<Story name="GitHub file" args={{ mode: "ready", details: GITHUB_STORY_FILE }} />
<Story name="Linear issue" args={{ mode: "ready", details: LINEAR_STORY_ISSUE }} />
<Story name="Linear project" args={{ mode: "ready", details: LINEAR_PROJECT_DETAILS }} />
<Story name="Linear cycle" args={{ mode: "ready", details: LINEAR_CYCLE_DETAILS }} />
<Story name="Granola note" args={{ mode: "ready", details: GRANOLA_STORY_NOTE }} />
<Story
  name="Granola note with excerpt"
  args={{
    mode: "ready",
    details: GRANOLA_STORY_NOTE,
    contexts: [
      referenceContextRow("ready", {
        quote: "Composer fix ships today. Mobile drafts land first, desktop follows next week.",
        quoteSource: "note",
      }),
    ],
  }}
/>
<Story name="Web hero" args={{ mode: "ready", details: WEB_DETAILS_HERO }} />
<Story name="Web thumbnail" args={{ mode: "ready", details: WEB_DETAILS_THUMB }} />
<Story name="Web without image" args={{ mode: "ready", details: WEB_DETAILS_NO_IMAGE }} />
<Story
  name="Web thumbnail with excerpt"
  args={{
    mode: "ready",
    details: WEB_DETAILS_THUMB,
    contexts: [referenceContextRow("ready", { quote: "Found the first bug in the paste path." })],
  }}
/>
<Story
  name="Reintersect conversation"
  args={{
    mode: "ready",
    details: REINTERSECT_CONVERSATION_DETAILS,
    reintersectRows: { "posts.reference": conversationRow },
  }}
/>
<Story
  name="Reintersect decision"
  args={{
    mode: "ready",
    details: REINTERSECT_DECISION_DETAILS,
    reintersectRows: { "decisions.byId": decisionRow },
  }}
/>
<Story
  name="Reintersect agent chat"
  args={{
    mode: "ready",
    details: REINTERSECT_AGENT_CHAT_DETAILS,
    reintersectRows: { "ai.conversation": agentRow },
  }}
/>
<Story
  name="Reintersect call at a moment"
  args={{
    mode: "ready",
    details: REINTERSECT_CALL_MOMENT_DETAILS,
    reintersectRows: {
      "calls.reference": REINTERSECT_CALL_ROW,
      "callRecap.transcriptSegment": REINTERSECT_CALL_SEGMENT_ROW,
    },
  }}
/>
<Story
  name="Reintersect call at a chat message"
  args={{
    mode: "ready",
    details: REINTERSECT_CALL_MESSAGE_DETAILS,
    reintersectRows: { "calls.reference": REINTERSECT_CALL_ROW },
  }}
/>
<Story
  name="Reintersect private conversation"
  args={{ mode: "ready", details: REINTERSECT_CONVERSATION_DETAILS }}
/>
<Story name="Placeholder" args={{ mode: "placeholder", details: LINEAR_STORY_ISSUE }} />
<Story name="Removed" args={{ mode: "removed", details: LINEAR_STORY_ISSUE }} />
<Story name="Rate limited" args={{ mode: "rateLimited", details: LINEAR_STORY_ISSUE }} />
<Story name="Disconnected" args={{ mode: "disconnected", details: LINEAR_STORY_ISSUE }} />
<Story name="Web failed" args={{ mode: "ready", details: WEB_DETAILS_FAILED }} />
<Story name="Editable" args={{ mode: "ready", details: GITHUB_STORY_PR, editable: true }} />
<Story
  name="Selected"
  args={{ mode: "ready", details: GITHUB_STORY_PR, editable: true, selected: true }}
/>
<Story
  name="With why line"
  args={{ mode: "ready", details: WEB_DETAILS_HERO, contexts: [referenceContextRow("ready")] }}
/>
<Story
  name="With quote"
  args={{
    mode: "ready",
    details: WEB_DETAILS_HERO,
    contexts: [
      referenceContextRow("ready", {
        quote: "A pasted link turns into a card with a title and an image.",
      }),
    ],
  }}
/>
