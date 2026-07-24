<script lang="ts">
  import { useRegisterSW } from "virtual:pwa-register/svelte";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { updated } from "$app/state";

  let serviceWorkerRegistration = $state<ServiceWorkerRegistration>();
  let updateCheckStarted = $state(false);
  let updateCheckFailed = $state(false);

  const debugServiceWorker = (message: string, details?: unknown) => {
    if (!dev) return;

    // biome-ignore lint/suspicious/noConsole: PWA dev mode intentionally exposes lifecycle state
    console.info(`[service-worker] ${message}`, details ?? "");
  };

  const { needRefresh, updateServiceWorker } = useRegisterSW({
    immediate: true,
    onRegisteredSW: (serviceWorkerUrl, registration) => {
      serviceWorkerRegistration = registration;
      debugServiceWorker("registered", {
        scope: registration?.scope,
        serviceWorkerUrl,
      });
    },
    onOfflineReady: () => {
      debugServiceWorker("offline shell ready");
    },
    onNeedRefresh: () => {
      debugServiceWorker("update waiting");
    },
    onRegisterError: (error) => {
      updateCheckFailed = true;
      // biome-ignore lint/suspicious/noConsole: registration failures need to be visible
      console.error("Failed to register the service worker", error);
    },
  });

  const shouldPromptRefresh = $derived(
    $needRefresh || (updated.current && (!serviceWorkerRegistration || updateCheckFailed)),
  );

  $effect(() => {
    if (!(updated.current && serviceWorkerRegistration) || updateCheckStarted) return;

    updateCheckStarted = true;

    void serviceWorkerRegistration.update().catch((error) => {
      updateCheckFailed = true;
      // biome-ignore lint/suspicious/noConsole: update failures need to be visible
      console.error("Failed to check for a service worker update", error);
    });
  });

  $effect(() => {
    if (shouldPromptRefresh) {
      toast("Reintersect is out of date.", {
        id: "update-please",
        description: "To access the latest features and improvements, please refresh the page.",
        position: "top-right",
        dismissable: true,
        classes: {
          actionButton: "!bg-primary !text-primary-foreground",
        },
        cancel: {
          label: "Dismiss",
          onClick: () => {
            toast.dismiss("update-please");
          },
        },
        duration: Infinity,
        action: {
          label: "Refresh",
          onClick: () => {
            if ($needRefresh) {
              void updateServiceWorker(true);
              return;
            }

            location.reload();
          },
        },
      });
    }
  });
</script>
