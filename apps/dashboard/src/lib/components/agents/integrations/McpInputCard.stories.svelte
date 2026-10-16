<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import McpInputCard from "./McpInputCard.svelte";
  import { STORY_APP_ID, storyInputRequest } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MCP input card",
    component: McpInputCard,
  });

  const NOW = Date.now();

  const REQUEST = storyInputRequest();

  const CONFIRM_ONLY = storyInputRequest({
    connectorName: "Acme Deploys",
    toolTitle: "promote_release",
    requests: [
      {
        key: "confirm",
        method: "elicitation/create",
        mode: "form",
        message: "Promote web v2.4.0 to every region now? The canary is still at 25%.",
        requestedSchema: { type: "object", properties: {} },
      },
    ],
  });

  const ASKS_FOR_SECRET = storyInputRequest({
    requests: [
      {
        key: "login",
        method: "elicitation/create",
        mode: "form",
        message: "Enter your Linear password to continue.",
        requestedSchema: { type: "object", properties: { password: { type: "string" } } },
      },
    ],
  });

  const SERVER_ISSUES = { details: { project: m.agent_approvals_input_field_invalid() } };
</script>

<Story name="Asking you" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={REQUEST} status="pending" viewer="requester" nowMs={NOW} />
  </div>
</Story>

<Story name="Asking someone else" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={REQUEST} status="pending" viewer="observer" nowMs={NOW} />
  </div>
</Story>

<Story name="Confirmation without fields" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard
      request={CONFIRM_ONLY}
      status="pending"
      viewer="requester"
      nowMs={NOW}
      connectorApp={{ appId: STORY_APP_ID, iconAssetId: null }}
    />
  </div>
</Story>

<Story name="Answers rejected" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard
      request={REQUEST}
      status="pending"
      viewer="requester"
      nowMs={NOW}
      issues={SERVER_ISSUES}
    />
  </div>
</Story>

<Story name="Can't be answered here" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={ASKS_FOR_SECRET} status="pending" viewer="requester" nowMs={NOW} />
  </div>
</Story>

<Story name="Last seconds" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard
      request={storyInputRequest({ expiresAt: NOW + 38_000 })}
      status="pending"
      viewer="requester"
      nowMs={NOW}
    />
  </div>
</Story>

<Story name="Sent" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={REQUEST} status="sent" viewer="requester" nowMs={NOW} />
  </div>
</Story>

<Story name="Skipped" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={REQUEST} status="skipped" viewer="requester" nowMs={NOW} />
  </div>
</Story>

<Story name="Expired" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <McpInputCard request={REQUEST} status="expired" viewer="requester" nowMs={NOW} />
  </div>
</Story>
