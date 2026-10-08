import type { ActivationOutcome, InstallOutcome } from "./types";

export const INSTALL_SETTLE_TIMEOUT_MS = 2000;
export const ACTIVATION_TIMEOUT_MS = 4000;

export const watchWaitingWorker = (
  registration: ServiceWorkerRegistration,
  onChange: (waiting: ServiceWorker | null) => void,
) => {
  const watched = new Set<ServiceWorker>();
  const report = () => onChange(registration.waiting);

  const watchWorker = (worker: ServiceWorker | null) => {
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    worker.addEventListener("statechange", handleStateChange);
  };

  const handleStateChange = () => {
    watchWorker(registration.waiting);
    report();
  };

  const handleUpdateFound = () => {
    watchWorker(registration.installing);
    report();
  };

  registration.addEventListener("updatefound", handleUpdateFound);
  watchWorker(registration.installing);
  watchWorker(registration.waiting);
  report();

  return () => {
    registration.removeEventListener("updatefound", handleUpdateFound);
    for (const worker of watched) worker.removeEventListener("statechange", handleStateChange);
  };
};

export const awaitInstallSettled = (registration: ServiceWorkerRegistration) =>
  new Promise<InstallOutcome>((resolve) => {
    if (!registration.installing) {
      resolve("ready");
      return;
    }

    const watched = new Set<ServiceWorker>();
    const finish = (outcome: InstallOutcome) => {
      clearTimeout(timer);
      registration.removeEventListener("updatefound", check);
      for (const worker of watched) worker.removeEventListener("statechange", check);
      resolve(outcome);
    };
    const check = () => {
      const { installing } = registration;
      if (installing?.state === "redundant") {
        finish("install-failed");
        return;
      }
      if (!installing) {
        finish([...watched].at(-1)?.state === "redundant" ? "install-failed" : "ready");
        return;
      }
      if (!watched.has(installing)) {
        watched.add(installing);
        installing.addEventListener("statechange", check);
      }
    };
    const timer = setTimeout(() => finish("installing"), INSTALL_SETTLE_TIMEOUT_MS);

    registration.addEventListener("updatefound", check);
    check();
  });

export const activateWaitingWorker = (registration: ServiceWorkerRegistration) =>
  new Promise<ActivationOutcome>((resolve) => {
    if (registration.installing) {
      resolve("installing");
      return;
    }

    const { waiting } = registration;
    if (!waiting) {
      resolve("no-waiting-worker");
      return;
    }

    const container = navigator.serviceWorker;
    const finish = (outcome: ActivationOutcome) => {
      clearTimeout(timer);
      container.removeEventListener("controllerchange", handleControllerChange);
      container.removeEventListener("message", handleMessage);
      waiting.removeEventListener("statechange", handleStateChange);
      resolve(outcome);
    };
    const handleControllerChange = () => finish("controller-changed");
    const handleStateChange = () => {
      if (waiting.state === "activated") finish("activated");
    };
    const handleMessage = (event: MessageEvent) => {
      if (event.source === waiting && event.data?.type === "UPDATE_DEFERRED") finish("installing");
    };
    const timer = setTimeout(() => finish("timeout"), ACTIVATION_TIMEOUT_MS);

    container.addEventListener("controllerchange", handleControllerChange);
    container.addEventListener("message", handleMessage);
    waiting.addEventListener("statechange", handleStateChange);
    waiting.postMessage({ type: "SKIP_WAITING" });
  });
