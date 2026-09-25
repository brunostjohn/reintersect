<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { todesktopUpdater } from "@todesktop/client-core";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { useIsDesktop } from "$lib/hooks";

  const isDesktop = useIsDesktop();

  // Web deploys reach the desktop app on reload like any other page; this only
  // covers updates to the ToDesktop wrapper itself, which need a restart.
  onMount(() => {
    if (!isDesktop.current) return;

    const subscription = todesktopUpdater.on("update-downloaded", () => {
      toast(m.sidebar_chrome_desktop_update_ready_title(), {
        id: "desktop-update-ready",
        description: m.sidebar_chrome_desktop_update_ready_description(),
        position: "top-right",
        dismissable: true,
        classes: {
          actionButton: "!bg-primary !text-primary-foreground",
        },
        cancel: {
          label: m.sidebar_chrome_desktop_update_later(),
          onClick: () => {
            toast.dismiss("desktop-update-ready");
          },
        },
        duration: Infinity,
        action: {
          label: m.sidebar_chrome_desktop_update_restart(),
          onClick: () => {
            void todesktopUpdater.restartAndInstall();
          },
        },
      });
    });

    return () => {
      void subscription.then((unsubscribe) => unsubscribe());
    };
  });
</script>
