<script module lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { IntegrationToolPart } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import IntegrationToolStep from "./IntegrationToolStep.svelte";
  import IntegrationToolStepStoryHost from "./IntegrationToolStepStoryHost.svelte";
  import {
    ACTION_TYPE,
    MCP_TYPE,
    STORY_ACTION_DONE,
    STORY_ACTION_FAILED,
    STORY_DEPLOY_TREE,
    STORY_INSERTED,
    storyApprovalRequest,
    storyInputRequest,
    storyPart,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Integration tool step",
    component: IntegrationToolStep,
  });

  const DISCLOSURE_KEY = "integration-step";

  const INSERTING = storyPart({});
  const INSERTED = storyPart({ state: "output-available", output: STORY_INSERTED });
  const INSERT_FAILED = storyPart({
    state: "output-available",
    output: { status: "failed", reason: "read-only-circle" },
  });
  const ACTION_DONE = storyPart({
    type: ACTION_TYPE,
    state: "output-available",
    output: STORY_ACTION_DONE,
  });
  const ACTION_FAILED = storyPart({
    type: ACTION_TYPE,
    state: "output-available",
    output: STORY_ACTION_FAILED,
  });
  const WAITING = storyPart({
    type: ACTION_TYPE,
    state: "output-available",
    preliminary: true,
    output: storyApprovalRequest({ preview: STORY_DEPLOY_TREE }),
  });
  const DENIED = storyPart({
    type: ACTION_TYPE,
    state: "output-available",
    output: { status: "denied", approvalId: "approval-story", message: "The member said no." },
  });
  const MCP_USED = storyPart({
    type: MCP_TYPE,
    state: "output-available",
    output: { status: "completed", isError: false, text: "Created ENG-4812.", truncated: false },
  });
  const MCP_ASKING = storyPart({
    type: MCP_TYPE,
    state: "output-available",
    preliminary: true,
    output: storyInputRequest(),
  });
  const MCP_ASKING_OTHER = storyPart({
    type: MCP_TYPE,
    state: "output-available",
    preliminary: true,
    output: storyInputRequest({ memberId: "member-other" }),
  });
  const MCP_INPUT_UNANSWERED = storyPart({
    type: MCP_TYPE,
    state: "output-available",
    output: {
      status: "input-required",
      connectorId: "connector-story",
      requests: storyInputRequest().requests,
    },
  });
  const detailOf = (part: IntegrationToolPart) => part as unknown as TranscriptPart;

  const PERSISTED_ACTION = storyPart({ type: ACTION_TYPE, state: "output-available" });
  const PERSISTED_WAITING = storyPart({ type: ACTION_TYPE, state: "output-available" });
</script>

{#snippet step(part: IntegrationToolPart, shimmer = false)}
  <IntegrationToolStep
    {part}
    partIndex={3}
    isLast
    {shimmer}
    conversationId="conversation-story"
    disclosureKey={DISCLOSURE_KEY}
  />
{/snippet}

<Story name="Preparing a block" asChild>
  <IntegrationToolStepStoryHost>{@render step(INSERTING, true)}</IntegrationToolStepStoryHost>
</Story>

<Story name="Prepared block" asChild>
  <IntegrationToolStepStoryHost detail={detailOf(INSERTED)}>
    {@render step(INSERTED)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Block failed" asChild>
  <IntegrationToolStepStoryHost openKey={DISCLOSURE_KEY} detail={detailOf(INSERT_FAILED)}>
    {@render step(INSERT_FAILED)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Action ran" asChild>
  <IntegrationToolStepStoryHost openKey={DISCLOSURE_KEY} detail={detailOf(ACTION_DONE)}>
    {@render step(ACTION_DONE)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Action failed" asChild>
  <IntegrationToolStepStoryHost openKey={DISCLOSURE_KEY} detail={detailOf(ACTION_FAILED)}>
    {@render step(ACTION_FAILED)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Waiting for your approval" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending" }}>
    {@render step(WAITING, true)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Waiting for someone else's approval" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending", memberId: "member-other" }}>
    {@render step(WAITING, true)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Approved, still running" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Approved" }}>
    {@render step(WAITING, true)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Denied" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Denied" }}>
    {@render step(DENIED)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Expired" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Expired" }}>
    {@render step(PERSISTED_ACTION)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="MCP tool used" asChild>
  <IntegrationToolStepStoryHost>{@render step(MCP_USED)}</IntegrationToolStepStoryHost>
</Story>

<Story name="Approval loading after reload" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending" }} detail="loading">
    {@render step(PERSISTED_WAITING)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Approval restored after reload" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending" }} detail={detailOf(WAITING)}>
    {@render step(PERSISTED_WAITING)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Detail failed to load" asChild>
  <IntegrationToolStepStoryHost openKey={DISCLOSURE_KEY} detail="error">
    {@render step(PERSISTED_ACTION)}
  </IntegrationToolStepStoryHost>
</Story>

<Story name="MCP asking for your input" asChild>
  <IntegrationToolStepStoryHost>{@render step(MCP_ASKING, true)}</IntegrationToolStepStoryHost>
</Story>

<Story name="MCP asking someone else" asChild>
  <IntegrationToolStepStoryHost
    >{@render step(MCP_ASKING_OTHER, true)}</IntegrationToolStepStoryHost
  >
</Story>

<Story name="MCP input never answered" asChild>
  <IntegrationToolStepStoryHost>{@render step(MCP_INPUT_UNANSWERED)}</IntegrationToolStepStoryHost>
</Story>
