<script module lang="ts">
  import type { McpToolView } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import McpToolRow from "./McpToolRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP tool row",
  });

  const BASE: McpToolView = {
    name: "search_issues",
    title: "Search issues",
    description: "Find issues by text, label or assignee.",
    kind: "read",
    allowed: true,
    approval: "default",
    ask: "auto",
    approvalFor: { ask: "always", auto: "default" },
    choice: "open",
    reconsent: [],
  };

  const WRITE: McpToolView = {
    ...BASE,
    name: "create_issue",
    title: "Create issue",
    description: "Open a new issue in a team.",
    kind: "write",
    ask: "ask",
    approvalFor: { ask: "default", auto: "never" },
  };

  const DESTRUCTIVE: McpToolView = {
    ...BASE,
    name: "delete_issue",
    title: "Delete issue",
    description: "Permanently delete an issue and its comments.",
    kind: "destructive",
    ask: "ask",
    approvalFor: { ask: "default", auto: "default" },
    choice: "fixed",
  };

  const LONG: McpToolView = {
    ...WRITE,
    name: "bulk_update_issue_labels_across_every_team_in_the_workspace",
    title: null,
    description:
      "Updates labels on many issues at once. Accepts a filter, the labels to add and the labels to remove, and returns every issue it touched along with the previous labels so the change can be undone later.",
  };
</script>

{#snippet row(tool: McpToolView)}
  <ul class="mx-auto max-w-[704px] divide-y rounded-xl border p-0">
    <McpToolRow {tool} onallowed={() => undefined} onask={() => undefined} />
  </ul>
{/snippet}

<Story name="Read-only">{@render row(BASE)}</Story>

<Story name="Makes changes, asks first">{@render row(WRITE)}</Story>

<Story name="Makes changes, runs without asking">{@render row({ ...WRITE, ask: "auto" })}</Story>

<Story name="Destructive">{@render row(DESTRUCTIVE)}</Story>

<Story name="Turned off">{@render row({ ...WRITE, allowed: false })}</Story>

<Story name="New tool">{@render row({ ...WRITE, allowed: false, reconsent: ["new"] })}</Story>

<Story name="Now destructive">
  {@render row({ ...DESTRUCTIVE, reconsent: ["write", "destructive"] })}
</Story>

<Story name="Long name and description">{@render row(LONG)}</Story>
