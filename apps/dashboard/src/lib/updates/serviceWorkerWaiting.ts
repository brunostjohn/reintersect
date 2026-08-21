import type { ActivationOutcome } from "./types";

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
  new Promise<void>((resolve) => {
    const { installing } = registration;
    if (!installing) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      installing.removeEventListener("statechange", handleStateChange);
      resolve();
    };
    const handleStateChange = () => {
      if (installing.state !== "installing") finish();
    };
    const timer = setTimeout(finish, INSTALL_SETTLE_TIMEOUT_MS);

    installing.addEventListener("statechange", handleStateChange);
  });

export const activateWaitingWorker = (registration: ServiceWorkerRegistration) =>
  new Promise<ActivationOutcome>((resolve) => {
    const { waiting } = registration;
    if (!waiting) {
      resolve("no-waiting-worker");
      return;
    }

    const container = navigator.serviceWorker;
    const finish = (outcome: ActivationOutcome) => {
      clearTimeout(timer);
      container.removeEventListener("controllerchange", handleControllerChange);
      resolve(outcome);
    };
    const handleControllerChange = () => finish("controller-changed");
    const timer = setTimeout(() => finish("timeout"), ACTIVATION_TIMEOUT_MS);

    container.addEventListener("controllerchange", handleControllerChange);
    waiting.postMessage({ type: "SKIP_WAITING" });
  });
