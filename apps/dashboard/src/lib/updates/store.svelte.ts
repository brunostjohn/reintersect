import type { UpdateNeededReason } from "@reintersect/database/zero";
import type {
  AppUpdateProblem,
  AppUpdateProperties,
  AppUpdateSeverity,
  AppUpdateTrigger,
  ZeroUpdateReasonType,
} from "./types";
import { captureException } from "@sentry/sveltekit";
import { createContext, onDestroy, onMount, untrack } from "svelte";
import { navigating, updated } from "$app/state";
import { analytics } from "$lib/analytics";
import { hardNavigate } from "./navigate";
import {
  activateWaitingWorker,
  awaitInstallSettled,
  watchWaitingWorker,
} from "./serviceWorkerWaiting";
import { captureCompletedUpdate, rememberPendingUpdate } from "./updateAnalytics";

const UPDATE_CHECK_INTERVAL_MS = 60_000;

export class AppUpdateStore {
  #swWaiting = $state(false);
  #zeroReason = $state<ZeroUpdateReasonType | null>(null);
  #registration = $state<ServiceWorkerRegistration>();
  #updateCheckFailed = $state(false);
  #hidden = $state(document.visibilityState === "hidden");
  #problem = $state<AppUpdateProblem | null>(null);

  #applying = false;
  #navigated = false;
  #leavingPage = false;
  #controlled = navigator.serviceWorker?.controller != null;
  #targetHref: string | null = null;
  #attempt: AppUpdateProperties | null = null;
  #stopWaitingWatch: (() => void) | null = null;
  #checkInterval: ReturnType<typeof setInterval>;

  constructor() {
    window.addEventListener("pagehide", this.#handlePageHide);
    window.addEventListener("pageshow", this.#handlePageShow);
    document.addEventListener("visibilitychange", this.#handleVisibilityChange);
    navigator.serviceWorker?.addEventListener("controllerchange", this.#handleControllerChange);
    this.#checkInterval = setInterval(() => this.#checkForUpdate(), UPDATE_CHECK_INTERVAL_MS);

    $effect(() => {
      if (updated.current) this.#checkForUpdate();
    });

    $effect(() => {
      if (this.#hidden && this.updateReady) untrack(() => void this.applyUpdate("hidden_tab"));
    });
  }

  dispose() {
    window.removeEventListener("pagehide", this.#handlePageHide);
    window.removeEventListener("pageshow", this.#handlePageShow);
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
    return this.updateReady || this.#zeroReason !== null || this.#problem !== null;
  }

  get problem() {
    return this.#problem;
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
    if (this.#leavingPage || this.#applying || this.#navigated) return;
    this.#applying = true;
    this.#problem = null;
    this.#targetHref = targetHref ?? this.#targetHref;

    this.#attempt = {
      trigger,
      severity: this.severity,
      sw_waiting: this.#swWaiting,
      kit_updated: updated.current,
      zero_reason: this.#zeroReason ?? undefined,
    };

    const registration = this.#registration;
    if (registration) {
      if (!(registration.waiting || registration.installing))
        await registration.update().catch(() => {});
      const install = await awaitInstallSettled(registration);
      if (install !== "ready") {
        this.#deferUpdate(install);
        return;
      }

      const outcome = await activateWaitingWorker(registration);
      if (outcome === "timeout" || outcome === "installing") {
        this.#deferUpdate(outcome);
        return;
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
    if (this.#attempt) rememberPendingUpdate(this.#attempt);
    hardNavigate(this.#targetHref ?? location.href);
  };

  #deferUpdate(problem: AppUpdateProblem) {
    if (this.#navigated) return;
    this.#problem = problem;
    this.#applying = false;

    if (problem === "installing") return;
    try {
      analytics.capture("app_update_failed", { reason: problem });
      captureException(new Error(`Service worker update failed: ${problem}`));
    } catch {}
  }

  #checkForUpdate() {
    const registration = this.#registration;
    if (
      !registration ||
      navigating.to !== null ||
      this.#navigated ||
      this.#applying ||
      registration.installing
    )
      return;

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

    this.#attempt ??= {
      trigger: "another_tab",
      severity: this.severity,
      sw_waiting: this.#swWaiting,
      kit_updated: updated.current,
      zero_reason: this.#zeroReason ?? undefined,
    };
    this.completeUpdate();
  };

  #handleVisibilityChange = () => {
    this.#hidden = document.visibilityState === "hidden";
    if (!this.#hidden) this.#checkForUpdate();
  };

  #handlePageHide = () => {
    this.#leavingPage = true;
  };

  #handlePageShow = () => {
    this.#leavingPage = false;
    this.#handleVisibilityChange();
  };
}

const [useAppUpdate, setStoreContext] = createContext<AppUpdateStore>();

/** Creates the store, owns its lifecycle, and provides it to descendants. */
export const setAppUpdateContext = () => {
  const store = new AppUpdateStore();
  onMount(captureCompletedUpdate);
  onDestroy(() => store.dispose());
  return setStoreContext(store);
};

export { useAppUpdate };
