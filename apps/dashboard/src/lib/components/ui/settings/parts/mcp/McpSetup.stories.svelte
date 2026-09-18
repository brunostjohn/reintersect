<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { MCP_CLIENTS, PLUGIN_HOSTS } from "./clients";
  import McpSetup from "./McpSetup.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/MCP",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";
</script>

<Story name="Coding agents">
  <div class={FRAME}>
    <McpSetup clients={PLUGIN_HOSTS} initial="claude-code" label="Coding agents" />
  </div>
</Story>

<Story name="MCP clients">
  <div class={FRAME}>
    <McpSetup clients={MCP_CLIENTS} initial="claude" label="MCP clients" />
  </div>
</Story>
