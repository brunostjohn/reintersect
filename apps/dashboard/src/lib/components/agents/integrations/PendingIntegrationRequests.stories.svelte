<script module lang="ts">
  import type { IndexedChainPart } from "$lib/components/agents/parts/types";
  import type { IntegrationToolPart } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_ITEMS,
    storyExecutePart,
  } from "$lib/components/agents/parts/connectorItemFixtures";
  import IntegrationToolStepStoryHost from "./IntegrationToolStepStoryHost.svelte";
  import PendingIntegrationRequests from "./PendingIntegrationRequests.svelte";
  import {
    ACTION_TYPE,
    MCP_TYPE,
    STORY_DEPLOY_TREE,
    storyApprovalRequest,
    storyInputRequest,
    storyPart,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Pending integration requests",
    component: PendingIntegrationRequests,
  });

  const NO_FULL_PARTS = new Map();

  const itemsOf = (...parts: ReadonlyArray<IntegrationToolPart | { readonly type: string }>) =>
    parts.map((part, partIndex) => ({ part, partIndex })) as unknown as IndexedChainPart[];

  const APPROVAL = storyPart({
    type: ACTION_TYPE,
    state: "output-available",
    preliminary: true,
    output: storyApprovalRequest({ preview: STORY_DEPLOY_TREE }),
  });
  const INPUT = storyPart({
    type: MCP_TYPE,
    toolCallId: "call-input",
    state: "output-available",
    preliminary: true,
    output: storyInputRequest(),
  });
  const FINISHED = storyPart({
    type: MCP_TYPE,
    state: "output-available",
    output: { status: "completed", isError: false, text: "Created ENG-4812.", truncated: false },
  });

  const EXECUTE_APPROVAL = storyExecutePart({
    toolCallId: "call-story",
    preliminary: true,
    items: [
      STORY_ITEMS.listIssues,
      {
        ...STORY_ITEMS.promoteWaiting,
        result: {
          ...STORY_ITEMS.promoteWaiting.result,
          approval: { ...STORY_ITEMS.promoteWaiting.result.approval, approvalId: "approval-story" },
        },
      },
    ],
  });
  const EXECUTE_INPUT = storyExecutePart({
    toolCallId: "call-execute-input",
    preliminary: true,
    items: [STORY_ITEMS.searchPages, STORY_ITEMS.createPageInput],
  });
</script>

<Story name="Approval waiting under a collapsed chain" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending" }}>
    <PendingIntegrationRequests
      items={itemsOf(FINISHED, APPROVAL)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Approval status still loading" asChild>
  <IntegrationToolStepStoryHost approval="loading">
    <PendingIntegrationRequests
      items={itemsOf(APPROVAL)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Connector asking for input" asChild>
  <IntegrationToolStepStoryHost>
    <PendingIntegrationRequests
      items={itemsOf(INPUT)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Approved already, nothing to show" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Approved" }}>
    <PendingIntegrationRequests
      items={itemsOf(APPROVAL)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Nothing waiting" asChild>
  <IntegrationToolStepStoryHost>
    <PendingIntegrationRequests
      items={itemsOf(FINISHED)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Connector call item waiting for approval" asChild>
  <IntegrationToolStepStoryHost approval={{ status: "Pending" }}>
    <PendingIntegrationRequests
      items={itemsOf(FINISHED, EXECUTE_APPROVAL)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>

<Story name="Connector call item asking for input" asChild>
  <IntegrationToolStepStoryHost>
    <PendingIntegrationRequests
      items={itemsOf(EXECUTE_INPUT)}
      fullParts={NO_FULL_PARTS}
      conversationId="conversation-story"
    />
  </IntegrationToolStepStoryHost>
</Story>
