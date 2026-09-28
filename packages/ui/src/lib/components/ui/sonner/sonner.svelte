<script lang="ts">
  import type { ToasterProps as SonnerProps } from "svelte-sonner";
  import { mode } from "mode-watcher";
  import { Toaster } from "svelte-sonner";

  let { ...restProps }: SonnerProps = $props();
</script>

<Toaster
  theme={mode.current}
  class="toaster group"
  mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 16px)" }}
  toastOptions={{
    classes: {
      toast:
        "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
      description: "group-[.toast]:text-muted-foreground",
      actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
      cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
    },
  }}
  {...restProps}
/>
