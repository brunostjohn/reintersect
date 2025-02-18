<script lang="ts">
  import { Sidebar, Breadcrumb, Separator, cn } from "@reintersect/ui";

  const sidebar = Sidebar.useSidebar();
</script>

<header
  class="z-10 flex h-14 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12"
  style="app-region: drag;"
>
  <div class="flex items-center gap-2 px-4">
    <Sidebar.Trigger
      style="app-region: no-drag;"
      class={cn(
        "-ml-1 transition-all hover:bg-muted-foreground/30",
        !sidebar.open && globalThis.RE_IN_DESKTOP_ENV ? "ml-16" : ""
      )}
    />
    <Separator orientation="vertical" class="mr-2 h-4" />
  </div>
</header>
