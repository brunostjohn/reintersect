import type { UpdateNeededReason } from "@reintersect/database/zero";
import type { AppUpdateSeverity, AppUpdateTrigger, ZeroUpdateReasonType } from "./types";
import { captureException } from "@sentry/sveltekit";
import { createContext, onDestroy } from "svelte";
import { navigating, updated } from "$app/state";
import { analytics } from "$lib/analytics";
import { hardNavigate } from "./navigate";
import {
  activateWaitingWorker,
  awaitInstallSettled,
  watchWaitingWorker,
} from "./serviceWorkerWaiting";

const UPDATE_CHECK_INTERVAL_MS = 60_000;

export class AppUpdateStore {
  #swWaiting = $state(false);
  #zeroReason = $state<ZeroUpdateReasonType | null>(null);
  #registration = $state<ServiceWorkerRegistration>();
  #updateCheckFailed = $state(false);
  #hidden = $state(document.visibilityState === "hidden");

  #applying = false;
  #navigated = false;
  #controlled = navigator.serviceWorker?.controller != null;
  #targetHref: string | null = null;
  #stopWaitingWatch: (() => void) | null = null;
  #checkInterval: ReturnType<typeof setInterval>;

  constructor() {
    document.addEventListener("visibilitychange", this.#handleVisibilityChange);
    navigator.serviceWorker?.addEventListener("controllerchange", this.#handleControllerChange);
    this.#checkInterval = setInterval(() => this.#checkForUpdate(), UPDATE_CHECK_INTERVAL_MS);

    $effect(() => {
      if (updated.current) this.#checkForUpdate();
    });

    $effect(() => {
      if (this.#hidden && this.updateReady) void this.applyUpdate("hidden_tab");
    });
  }

  dispose() {
    document.removeEventListener("visibilitychange", this.#handleVisibilityChange);
    navigator.serviceWorker?.removeEventListener("controllerchange", this.#handleControllerChange);
    clearInterval(this.#checkInterval);
    this.#stopWaitingWatch?.();
    this.#stopWaitingWatch = null;
  }

  /** A navigation or reload right now would land on the new build. */
  get updateReady() {
    return this.#swWaiting || (updated.current && (!this.#controlled || this.#updateCheckFailed));
  }

  /** An update is worth prompting for, even if the new build has not finished installing. */
  get updateAvailable() {
    return this.updateReady || this.#zeroReason !== null;
  }

  get severity(): AppUpdateSeverity {
    return this.#zeroReason !== null && this.#zeroReason !== "NewClientGroup" ? "blocking" : "soft";
  }

  get zeroReason() {
    return this.#zeroReason;
  }

  get swWaiting() {
    return this.#swWaiting;
  }

  get kitUpdated() {
    return updated.current;
  }

  adoptRegistration(registration: ServiceWorkerRegistration | undefined) {
    if (!registration || this.#registration === registration) return;

    this.#registration = registration;
    this.#stopWaitingWatch?.();
    this.#stopWaitingWatch = watchWaitingWorker(registration, (waiting) => {
      this.#swWaiting = waiting !== null;
    });
  }

  markUpdateCheckFailed() {
    this.#updateCheckFailed = true;
  }

  zeroUpdateNeeded(reason: UpdateNeededReason) {
    if (this.#zeroReason === null || reason.type !== "NewClientGroup") {
      this.#zeroReason = reason.type;
    }

    analytics.capture("zero_update_needed", { reason: reason.type });
    this.#checkForUpdate();
  }

  async applyUpdate(trigger: AppUpdateTrigger, targetHref?: string) {
    if (this.#applying || this.#navigated) return;
    this.#applying = true;
    this.#targetHref = targetHref ?? null;

    analytics.capture("app_update_applied", {
      trigger,
      severity: this.severity,
      sw_waiting: this.#swWaiting,
      kit_updated: updated.current,
      zero_reason: this.#zeroReason ?? undefined,
    });

    const registration = this.#registration;
    if (registration) {
      await registration.update().catch(() => {});
      await awaitInstallSettled(registration);

      const outcome = await activateWaitingWorker(registration);
      if (outcome === "timeout") {
        captureException(new Error("Service worker activation timed out while applying an update"));
      }
    }

    this.completeUpdate();
  }

  /**
   * The single navigation point of the update flow. Reached from applyUpdate,
   * from the register wrapper's onNeedReload, and from controllerchange when
   * another tab activated the new worker.
   */
  completeUpdate = () => {
    if (this.#navigated) return;
    this.#navigated = true;
    hardNavigate(this.#targetHref ?? location.href);
  };

  #checkForUpdate() {
    const registration = this.#registration;
    if (!registration || navigating.to !== null || this.#navigated) return;

    registration.update().then(
      () => {
        this.#updateCheckFailed = false;
      },
      () => {
        this.#updateCheckFailed = true;
      },
    );
  }

  #handleControllerChange = () => {
    if (!this.#controlled) {
      this.#controlled = true;
      return;
    }

    this.completeUpdate();
  };

  #handleVisibilityChange = () => {
    this.#hidden = document.visibilityState === "hidden";
    if (!this.#hidden) this.#checkForUpdate();
  };
}

const [useAppUpdate, setStoreContext] = createContext<AppUpdateStore>();

/** Creates the store, owns its lifecycle, and provides it to descendants. */
export const setAppUpdateContext = () => {
  const store = new AppUpdateStore();
  onDestroy(() => store.dispose());
  return setStoreContext(store);
};

export { useAppUpdate };
