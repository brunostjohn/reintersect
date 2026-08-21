<script lang="ts">
  import Plug from "@lucide/svelte/icons/plug";
  import McpSetup from "./McpSetup.svelte";
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8">
    <div class="min-w-0 space-y-1">
      <div class="flex min-w-0 items-center gap-2.5">
        <Plug class="size-6 shrink-0 text-muted-foreground" />
        <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">MCP</h1>
      </div>
      <p class="text-[13px] text-muted-foreground sm:text-[13.5px]">
        Connect Claude, Cursor, and other MCP clients to your workspace.
      </p>
    </div>
  </header>

  <div class="space-y-2">
    <span class="block text-sm font-medium text-muted-foreground">Setup</span>
    <McpSetup />
  </div>
</section>
