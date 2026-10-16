<script module lang="ts">
  import type { AddMcpServerProblem } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AddMcpServerForm from "./AddMcpServerForm.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Add MCP server form",
  });

  const DUPLICATE: AddMcpServerProblem = {
    _tag: "duplicate",
    connectorId: "connector-linear",
    line: "This server is already added.",
  };

  const NEEDS_CLIENT: AddMcpServerProblem = {
    _tag: "needsClient",
    line: "This server doesn't let Reintersect register itself. Create an OAuth client in the server's developer settings and add it below.",
  };

  const BLOCKED: AddMcpServerProblem = {
    _tag: "other",
    line: "That address points to a private network, so Reintersect can't reach it.",
  };
</script>

{#snippet form(problem: AddMcpServerProblem | null, pending = false)}
  <div class="mx-auto max-w-[704px] p-6">
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      <AddMcpServerForm
        {pending}
        {problem}
        onsubmit={() => undefined}
        oncancel={() => undefined}
        onopen={() => undefined}
      />
    </div>
  </div>
{/snippet}

<Story name="Empty">{@render form(null)}</Story>

<Story name="Adding">{@render form(null, true)}</Story>

<Story name="Already added">{@render form(DUPLICATE)}</Story>

<Story name="Needs an OAuth client">{@render form(NEEDS_CLIENT)}</Story>

<Story name="Private address">{@render form(BLOCKED)}</Story>
