<script lang="ts">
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
      toast("A new version of Reintersect is ready.", {
        id: "desktop-update-ready",
        description: "Restart the app to finish updating.",
        position: "top-right",
        dismissable: true,
        classes: {
          actionButton: "!bg-primary !text-primary-foreground",
        },
        cancel: {
          label: "Later",
          onClick: () => {
            toast.dismiss("desktop-update-ready");
          },
        },
        duration: Infinity,
        action: {
          label: "Restart",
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
