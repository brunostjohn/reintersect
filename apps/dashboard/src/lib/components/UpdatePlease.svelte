<script lang="ts">
  import { useRegisterSW } from "virtual:pwa-register/svelte";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { updated } from "$app/state";

  const UPDATE_CHECK_INTERVAL_MS = 60 * 1000;

  let serviceWorkerRegistration = $state<ServiceWorkerRegistration>();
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

  const checkForServiceWorkerUpdate = (registration: ServiceWorkerRegistration) => {
    void registration
      .update()
      .then(() => {
        updateCheckFailed = false;
      })
      .catch((error) => {
        updateCheckFailed = true;
        // biome-ignore lint/suspicious/noConsole: update failures need to be visible
        console.error("Failed to check for a service worker update", error);
      });
  };

  // Checking once per page is not enough: updated.current flips only once,
  // so a waiting worker found by an early check can be older than the latest
  // deploy and the banner would apply a stale build. Re-check on an interval
  // so the waiting worker (and the banner) always track the newest build.
  $effect(() => {
    if (!(updated.current && serviceWorkerRegistration)) return;

    checkForServiceWorkerUpdate(serviceWorkerRegistration);
  });

  $effect(() => {
    const registration = serviceWorkerRegistration;
    if (!registration) return;

    const interval = setInterval(
      () => checkForServiceWorkerUpdate(registration),
      UPDATE_CHECK_INTERVAL_MS,
    );
    return () => clearInterval(interval);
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
