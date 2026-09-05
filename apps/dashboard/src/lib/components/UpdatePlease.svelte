<script lang="ts">
  import { useRegisterSW } from "virtual:pwa-register/svelte";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { analytics } from "$lib/analytics";
  import { useAppUpdate } from "$lib/updates";

  const appUpdate = useAppUpdate();

  const prompt = { key: "" };
  const problemDescriptions = {
    installing: "The update is still downloading. Please try again in a moment.",
    "install-failed": "The update could not finish downloading. Please try again.",
    timeout: "The update did not finish. Please try again.",
  };

  useRegisterSW({
    immediate: true,
    onRegisteredSW: (serviceWorkerUrl, registration) => {
      appUpdate.adoptRegistration(registration);
      if (dev) {
        // biome-ignore lint/suspicious/noConsole: PWA dev mode intentionally exposes lifecycle state
        console.info("[service-worker] registered", {
          scope: registration?.scope,
          serviceWorkerUrl,
        });
      }
    },
    onNeedReload: () => {
      appUpdate.completeUpdate();
    },
    onRegisterError: (error) => {
      appUpdate.markUpdateCheckFailed();
      // biome-ignore lint/suspicious/noConsole: registration failures need to be visible
      console.error("Failed to register the service worker", error);
    },
  });

  $effect(() => {
    if (!appUpdate.updateAvailable) {
      prompt.key = "";
      toast.dismiss("update-please");
      return;
    }

    const { severity, problem } = appUpdate;
    const promptKey = `${severity}:${problem ?? "ready"}`;
    if (prompt.key === promptKey) return;

    const blocking = severity === "blocking";
    const description = blocking
      ? "Syncing is paused until the app updates. Update now to reconnect."
      : "To access the latest features and improvements, please refresh the page.";

    toast(blocking ? "Reintersect must update to keep syncing." : "Reintersect is out of date.", {
      id: "update-please",
      description: problem ? problemDescriptions[problem] : description,
      position: "top-right",
      dismissable: !blocking,
      classes: {
        actionButton: "!bg-primary !text-primary-foreground",
      },
      cancel: blocking
        ? undefined
        : {
            label: "Dismiss",
            onClick: () => {
              toast.dismiss("update-please");
            },
          },
      duration: Infinity,
      action: {
        label: blocking ? "Update now" : "Refresh",
        onClick: () => {
          void appUpdate.applyUpdate("click");
        },
      },
    });

    prompt.key = promptKey;
    analytics.capture("app_update_prompted", {
      severity,
      sw_waiting: appUpdate.swWaiting,
      kit_updated: appUpdate.kitUpdated,
      zero_reason: appUpdate.zeroReason ?? undefined,
    });
  });
</script>
