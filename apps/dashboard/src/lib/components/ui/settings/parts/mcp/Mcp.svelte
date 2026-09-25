<script lang="ts">
  import Plug from "@lucide/svelte/icons/plug";
  import { m } from "@reintersect/copy/messages";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { eq, McpRPCClient } from "$lib/effect";
  import { MCP_CLIENTS, PLUGIN_HOSTS, PLUGIN_REPOSITORY_URL } from "./clients";
  import { toMcpConnectionRow } from "./connectionRows";
  import McpConnections from "./McpConnections.svelte";
  import McpSetup from "./McpSetup.svelte";

  const PLUGIN_HEADING = m.settings_user_mcp_plugin_heading();
  const CLIENTS_HEADING = m.settings_user_mcp_clients_heading();

  const connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["mcpConnections"],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* McpRPCClient;

        return yield* client.ListMcpConnections();
      }),
    }),
  );

  const rows = $derived((connectionsQuery.data ?? []).map(toMcpConnectionRow));
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8">
    <div class="min-w-0 space-y-1">
      <div class="flex min-w-0 items-center gap-2.5">
        <Plug class="size-6 shrink-0 text-muted-foreground" />
        <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">
          {m.settings_user_nav_mcp()}
        </h1>
      </div>
      <p class="text-[13px] text-muted-foreground sm:text-[13.5px]">
        {m.settings_user_mcp_description()}
      </p>
    </div>
  </header>

  <section aria-labelledby="mcp-plugin-heading" class="mb-8 space-y-3">
    <div class="space-y-1">
      <h2 id="mcp-plugin-heading" class="text-sm font-medium text-muted-foreground">
        {PLUGIN_HEADING}
      </h2>
      <p class="text-[13px] leading-relaxed text-muted-foreground">
        {m.settings_user_mcp_plugin_description_prefix()}
        <a
          href={PLUGIN_REPOSITORY_URL}
          target="_blank"
          rel="noreferrer"
          class="text-foreground underline decoration-muted-foreground/40 underline-offset-2 transition-colors hover:decoration-foreground"
          >{m.settings_user_mcp_plugin_description_link()}</a
        >
        {m.settings_user_mcp_plugin_description_suffix()}
      </p>
    </div>
    <McpSetup clients={PLUGIN_HOSTS} initial="claude-code" label={PLUGIN_HEADING} />
  </section>

  <section aria-labelledby="mcp-clients-heading" class="mb-8 space-y-3">
    <div class="space-y-1">
      <h2 id="mcp-clients-heading" class="text-sm font-medium text-muted-foreground">
        {CLIENTS_HEADING}
      </h2>
      <p class="text-[13px] leading-relaxed text-muted-foreground">
        {m.settings_user_mcp_clients_description()}
      </p>
    </div>
    <McpSetup clients={MCP_CLIENTS} initial="claude" label={CLIENTS_HEADING} />
  </section>

  <div class="space-y-2">
    <span class="block text-sm font-medium text-muted-foreground"
      >{m.settings_user_mcp_connected_clients()}</span
    >
    <McpConnections
      {rows}
      loading={connectionsQuery.isPending}
      failed={connectionsQuery.isError}
      onRetry={() => connectionsQuery.refetch()}
      onDisconnected={() => connectionsQuery.refetch()}
    />
  </div>
</section>
