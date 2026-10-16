<script module lang="ts">
  import type { StoredItemOutputLoader } from "./itemDetail";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessStoryFrame from "$lib/components/agents/harness/HarnessStoryFrame.svelte";
  import {
    STORY_APPROVALS,
    STORY_HARNESS_CUT_PART,
    STORY_ITEMS,
    STORY_TRUNCATED_PART,
    storyExecutePart,
  } from "./connectorItemFixtures";
  import MultiExecuteStoryHost from "./MultiExecuteStoryHost.svelte";
  import { STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Connector calls",
    parameters: { layout: "fullscreen" },
  });

  const FULL_OUTPUT_DELAY_MS = 2500;

  const SEARCH_ROW = ["item-0"];

  const LINEAR_ROW = ["item-1"];

  const FIRST_ROW = ["item-0"];

  const pending: StoredItemOutputLoader = () => new Promise(() => undefined);

  const resolves =
    (output: unknown): StoredItemOutputLoader =>
    () =>
      Promise.resolve(output);

  const resolvesLater =
    (output: unknown): StoredItemOutputLoader =>
    () =>
      new Promise((resolve) => setTimeout(() => resolve(output), FULL_OUTPUT_DELAY_MS));

  const rejects: StoredItemOutputLoader = () => Promise.reject(new Error("Output not found"));

  const { nativeConnector, emptyConnector } = STORED_OUTPUT_PARTS;

  const STREAMING = {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-streaming",
    state: "input-streaming",
    input: { tools: [{ tool_slug: "LINEAR_LIST_ISSUES" }] },
  };

  const ERRORED = {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-errored",
    state: "output-error",
    input: {
      tools: [
        { tool_slug: "LINEAR_LIST_ISSUES", arguments: { team: "REI" } },
        { tool_slug: "mcp_notion__search_pages", arguments: { query: "launch" } },
      ],
    },
    errorText: "The tool input didn't match its schema.",
  };

  const EMPTY = {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-empty-batch",
    state: "output-available",
    input: { tools: [] },
    output: { successful: true, error: null, logId: null, data: { results: [] } },
  };

  const RUNNING = storyExecutePart({
    toolCallId: "execute-running",
    preliminary: true,
    items: [
      STORY_ITEMS.listIssuesRunning,
      STORY_ITEMS.searchPagesRunning,
      STORY_ITEMS.createPageQueued,
    ],
  });

  const SETTLED = storyExecutePart({
    toolCallId: "execute-settled",
    items: [
      STORY_ITEMS.listIssues,
      STORY_ITEMS.sendEmail,
      STORY_ITEMS.listIssuesTimedOut,
      STORY_ITEMS.rollbackDenied,
      STORY_ITEMS.promoteExpired,
    ],
  });

  const MIXED = storyExecutePart({
    toolCallId: "execute-mixed",
    items: [STORY_ITEMS.listIssues, STORY_ITEMS.searchPages, STORY_ITEMS.sendEmail],
  });

  const APPROVAL = storyExecutePart({
    toolCallId: "execute-approval",
    preliminary: true,
    items: [STORY_ITEMS.listIssues, STORY_ITEMS.promoteWaiting],
  });

  const TWO_APPROVALS = storyExecutePart({
    toolCallId: "execute-two-approvals",
    preliminary: true,
    items: [STORY_ITEMS.promoteWaiting, STORY_ITEMS.rollbackWaiting],
  });

  const DECIDED = storyExecutePart({
    toolCallId: "execute-decided",
    preliminary: true,
    items: [STORY_ITEMS.promoteRunning, STORY_ITEMS.rollbackDenied],
  });

  const INPUT = storyExecutePart({
    toolCallId: "execute-input",
    preliminary: true,
    items: [STORY_ITEMS.searchPages, STORY_ITEMS.createPageInput],
  });

  const CONNECTION = storyExecutePart({
    toolCallId: "execute-connection",
    items: [STORY_ITEMS.listIssues, STORY_ITEMS.createPageNeedsConnection],
  });

  const APP_ERROR = storyExecutePart({
    toolCallId: "execute-app-error",
    items: [STORY_ITEMS.createPageFailed],
  });

  const PROMOTE_PENDING = [{ id: STORY_APPROVALS.promote, status: "Pending" as const }];

  const PROMOTE_PENDING_ELSEWHERE = [
    { id: STORY_APPROVALS.promote, status: "Pending" as const, memberId: "member-other" },
  ];

  const BOTH_PENDING = [
    { id: STORY_APPROVALS.promote, status: "Pending" as const },
    { id: STORY_APPROVALS.rollback, status: "Pending" as const },
  ];

  const ONE_EACH = [
    { id: STORY_APPROVALS.promote, status: "Approved" as const },
    { id: STORY_APPROVALS.rollback, status: "Denied" as const },
  ];
</script>

<Story name="Old stored part">
  <HarnessStoryFrame
    title="Old stored part"
    note="A call stored before items carried a status. Each item gets its own row, read from the part's state as before: the web search with its sources, then Linear and Gmail. Nothing loads until a row opens."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={resolvesLater(nativeConnector.output)} />
  </HarnessStoryFrame>
</Story>

<Story name="Loading the full output">
  <HarnessStoryFrame
    title="Loading the full output"
    note="The Linear row opens on a summary of its own call: whether it worked, how many items came back and a short preview. The label shimmers while the full output loads."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={pending} opened={LINEAR_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Full output loaded">
  <HarnessStoryFrame
    title="Full output loaded"
    note="The full output arrived and replaced the summary with that call's result as JSON."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={resolves(nativeConnector.output)}
      opened={LINEAR_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Full output failed">
  <HarnessStoryFrame
    title="Full output failed"
    note="The full output couldn't load. The summary stays, and a short line under it says so and offers to try again."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={rejects} opened={LINEAR_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="No results">
  <HarnessStoryFrame
    title="No results"
    note="A call that came back empty still opens on its summary: it worked, 0 items, and the short preview of what it returned."
  >
    <MultiExecuteStoryHost part={emptyConnector} load={pending} opened={FIRST_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Web search row opened">
  <HarnessStoryFrame
    title="Web search row opened"
    note="A search row opens on its own call. Its sources stay under the row, so the summary shows the preview instead, and the full result follows."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={resolvesLater(nativeConnector.output)}
      opened={SEARCH_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Detail unavailable">
  <HarnessStoryFrame
    title="Detail unavailable"
    note="The synced detail itself couldn't load. The row stays shut and a line under it offers to try again."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={pending}
      detail="error"
      opened={LINEAR_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live call">
  <HarnessStoryFrame
    title="Live call"
    note="A call from the turn that is still streaming already holds its full output, so the row opens straight onto it without a fetch."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={pending}
      detail="inline"
      opened={LINEAR_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Loading">
  <HarnessStoryFrame
    title="Loading"
    note="The model is still writing the call, so there are no items yet. One row stands in for the whole batch until they arrive."
  >
    <MultiExecuteStoryHost part={STREAMING} load={pending} detail="inline" shimmer />
  </HarnessStoryFrame>
</Story>

<Story name="Error">
  <HarnessStoryFrame
    title="Error"
    note="The call failed before any item ran, so every item reads as failed."
  >
    <MultiExecuteStoryHost part={ERRORED} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Empty">
  <HarnessStoryFrame
    title="Empty"
    note="A batch with no items. One row says the connected apps were used and nothing more."
  >
    <MultiExecuteStoryHost part={EMPTY} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Queued and running">
  <HarnessStoryFrame
    title="Queued and running"
    note="Items run five at a time. Running and queued items shimmer, and each names its app: Linear from the catalog, Notion from the workspace's MCP connector."
  >
    <MultiExecuteStoryHost part={RUNNING} load={pending} detail="inline" shimmer />
  </HarnessStoryFrame>
</Story>

<Story name="Settled states">
  <HarnessStoryFrame
    title="Settled states"
    note="One row per settled item: it worked, it failed, it took too long, the member denied it, or nobody answered the approval in time."
  >
    <MultiExecuteStoryHost part={SETTLED} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Mixed batch">
  <HarnessStoryFrame
    title="Mixed batch"
    note="A catalog app and an MCP connector in one batch. Linear and Gmail come from the catalog; Notion is the workspace's own connector, named and drawn from its connector."
  >
    <MultiExecuteStoryHost part={MIXED} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Approval waiting">
  <HarnessStoryFrame
    title="Approval waiting"
    note="The promote item waits for the member, so its row asks for approval under its own label. Approve and Deny decide this item only; the Linear item already ran."
  >
    <MultiExecuteStoryHost
      part={APPROVAL}
      load={pending}
      detail="inline"
      approvals={PROMOTE_PENDING}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Approval waiting on someone else">
  <HarnessStoryFrame
    title="Approval waiting on someone else"
    note="Someone else started this run, so the card shows what is waiting and who can answer, without the buttons."
  >
    <MultiExecuteStoryHost
      part={APPROVAL}
      load={pending}
      detail="inline"
      approvals={PROMOTE_PENDING_ELSEWHERE}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Two approvals waiting">
  <HarnessStoryFrame
    title="Two approvals waiting"
    note="Two gated items in one batch each get their own card, so the member can approve one and deny the other."
  >
    <MultiExecuteStoryHost
      part={TWO_APPROVALS}
      load={pending}
      detail="inline"
      approvals={BOTH_PENDING}
    />
  </HarnessStoryFrame>
</Story>

<Story name="One approved, one denied">
  <HarnessStoryFrame
    title="One approved, one denied"
    note="The member approved the promote and denied the rollback. The approved item runs on; the denied one settles and the rest of the batch carries on."
  >
    <MultiExecuteStoryHost
      part={DECIDED}
      load={pending}
      detail="inline"
      approvals={ONE_EACH}
      shimmer
    />
  </HarnessStoryFrame>
</Story>

<Story name="Input requested">
  <HarnessStoryFrame
    title="Input requested"
    note="Notion asked for details before it creates the page. The form sits under that item's row."
  >
    <MultiExecuteStoryHost part={INPUT} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Connection required">
  <HarnessStoryFrame
    title="Connection required"
    note="The member hasn't connected Notion, so that item stopped and offers the connect card. The card goes away once the connection exists."
  >
    <MultiExecuteStoryHost part={CONNECTION} load={pending} detail="inline" />
  </HarnessStoryFrame>
</Story>

<Story name="Connected app error, loading">
  <HarnessStoryFrame
    title="Connected app error, loading"
    note="Notion reported an error to Claude Code. The row opens on a summary: the plain error line, then a preview of Notion's own message as Notion wrote it, while the full output loads."
  >
    <MultiExecuteStoryHost part={APP_ERROR} load={pending} opened={FIRST_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Connected app error">
  <HarnessStoryFrame
    title="Connected app error"
    note="The full output arrived. It keeps the plain error line, and Notion's own message sits in the output as Notion wrote it, without the wrapper the agent read it in."
  >
    <MultiExecuteStoryHost part={APP_ERROR} load={resolves(APP_ERROR.output)} opened={FIRST_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Truncated output">
  <HarnessStoryFrame
    title="Truncated output"
    note="The output was too long, so the item holds a summary. Opening the row loads this call's stored output, and Show the full output then reads this item's full result from it."
  >
    <MultiExecuteStoryHost
      part={STORY_TRUNCATED_PART}
      load={resolvesLater(STORY_TRUNCATED_PART.output)}
      opened={FIRST_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Truncated output, live">
  <HarnessStoryFrame
    title="Truncated output, live"
    note="A call from the turn that is still streaming already holds the full result, so Show the full output opens it without a fetch."
  >
    <MultiExecuteStoryHost
      part={STORY_TRUNCATED_PART}
      load={pending}
      detail="inline"
      opened={FIRST_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Cut output, Claude Code">
  <HarnessStoryFrame
    title="Cut output, Claude Code"
    note="Claude Code got only the beginning of a long Notion result. Its part keeps what it read, so there is no full output to load: the row shows that beginning and says it was cut, with no button."
  >
    <MultiExecuteStoryHost
      part={STORY_HARNESS_CUT_PART}
      load={pending}
      detail="inline"
      opened={FIRST_ROW}
    />
  </HarnessStoryFrame>
</Story>
