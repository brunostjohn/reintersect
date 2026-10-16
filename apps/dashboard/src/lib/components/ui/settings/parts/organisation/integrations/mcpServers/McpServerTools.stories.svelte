<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_CONNECTOR,
    STORY_CONNECTOR_REVIEW,
    STORY_SNAPSHOT_AT,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import McpServerTools from "./McpServerTools.svelte";
  import { mcpToolsOfConnector } from "./mcpServerStatus";
  import { McpToolDraft } from "./mcpToolDraft.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP server tools",
  });

  const draftFor = (connector: typeof STORY_CONNECTOR | typeof STORY_CONNECTOR_REVIEW) => {
    const tools = mcpToolsOfConnector(connector);

    return new McpToolDraft(() => ({
      tools,
      snapshotAt: connector.toolSnapshotAt,
      updatedAt: connector.updatedAt,
    }));
  };

  const empty = () => new McpToolDraft(() => ({ tools: [], snapshotAt: null, updatedAt: 0 }));

  const noTools = () =>
    new McpToolDraft(() => ({ tools: [], snapshotAt: STORY_SNAPSHOT_AT, updatedAt: 0 }));

  const edited = () => {
    const draft = draftFor(STORY_CONNECTOR);

    draft.setAllowed("update_issue", true);
    draft.setAsk("create_issue", "auto");

    return draft;
  };

  const flagged = () => {
    const draft = edited();

    draft.flag("destructive");

    return draft;
  };
</script>

{#snippet tools(
  draft: McpToolDraft,
  checkedAt: number | null,
  connected = true,
  saving = false,
  checkNote: string | null = null,
)}
  <div class="mx-auto max-w-[704px] p-6">
    <McpServerTools
      {draft}
      {checkedAt}
      {connected}
      checking={false}
      {checkNote}
      {saving}
      oncheck={() => undefined}
      onsave={() => undefined}
    />
  </div>
{/snippet}

<Story name="Waiting for a connection">{@render tools(empty(), null, false)}</Story>

<Story name="Connected, not listed yet">{@render tools(empty(), null)}</Story>

<Story name="Checking for tools">
  {@render tools(
    empty(),
    null,
    true,
    false,
    m.mcp_connectors_tools_refresh_started({ name: STORY_CONNECTOR.name }),
  )}
</Story>

<Story name="Server offers no tools">{@render tools(noTools(), STORY_SNAPSHOT_AT)}</Story>

<Story name="Tools">{@render tools(draftFor(STORY_CONNECTOR), STORY_SNAPSHOT_AT)}</Story>

<Story name="Checking for changes">
  {@render tools(
    draftFor(STORY_CONNECTOR),
    STORY_SNAPSHOT_AT,
    true,
    false,
    m.mcp_connectors_tools_refresh_started({ name: STORY_CONNECTOR.name }),
  )}
</Story>

<Story name="Unsaved changes">{@render tools(edited(), STORY_SNAPSHOT_AT)}</Story>

<Story name="Saving">{@render tools(edited(), STORY_SNAPSHOT_AT, true, true)}</Story>

<Story name="Tools need review">
  {@render tools(draftFor(STORY_CONNECTOR_REVIEW), STORY_SNAPSHOT_AT)}
</Story>

<Story name="Save refused, tool became destructive">
  {@render tools(flagged(), STORY_SNAPSHOT_AT)}
</Story>
