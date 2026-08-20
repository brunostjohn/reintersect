import { Duration } from "effect";
import { toast } from "svelte-sonner";

export type ActionFeedbackStatus = "idle" | "running" | "completed" | "failed";

const DEFAULT_COMPLETED_DURATION = 2000;
const DEFAULT_FAILED_DURATION = 2000;
const DEFAULT_RUNNING_MIN_DURATION = 1000;

const isPromiseLike = <T>(value: Promise<T> | T): value is Promise<T> =>
  typeof value === "object" && value !== null && "then" in value;

export interface ActionFeedbackTooltips {
  /** Tooltip shown while the wrapped action is running. */
  running: string;
  /** Tooltip shown during the transient success state after the action resolves. */
  completed: string;
  /** Tooltip shown when no action is running and no transient state is active. */
  idle: string;
  /** Tooltip shown during the transient failed state. Falls back to `idle` when omitted. */
  failed?: string;
  /** Success copy for async actions that switch to a promise toast after becoming invisible. */
  toast?: string;
  /** Error toast shown when the wrapped action rejects. Errors are still rethrown. */
  errorToast?: string;
}

export interface ActionFeedbackOptions {
  /**
   * Whether the action UI is currently visible to the user.
   *
   * Defaults to `true`. Pass hover/focus state for controls that disappear while an action may still
   * be running; hidden promise-returning actions switch to a promise toast when `tooltips.toast` is
   * provided. Synchronous actions cannot use promise toasts.
   */
  visible?: boolean;
  /** Tooltip and optional toast copy for each transient action state. */
  tooltips: ActionFeedbackTooltips;
  /**
   * Grace period before the `running` state appears at all.
   *
   * Defaults to zero, which enters `running` synchronously. Pass a short delay for actions that
   * usually settle faster than the eye can follow, so a quick success goes straight to `completed`
   * instead of flashing a spinner. `runningMinDuration` is measured from the moment `running`
   * becomes visible, and is skipped entirely when the action settles inside the grace period.
   */
  runningDelay?: Duration.Duration;
  /** Minimum duration to show the `running` state before moving to success or failure. */
  runningMinDuration?: Duration.Duration;
  /** Duration to show the transient `completed` state before returning to `idle`. Defaults to 2s. */
  completedDuration?: Duration.Duration;
  /** Duration to show the transient `failed` state before returning to `idle`. Defaults to 2s. */
  failedDuration?: Duration.Duration;
  /**
   * Whether rejected actions should expose a transient `failed` status for inline X/error UI.
   *
   * Defaults to `false`; prefer error toasts for failures unless inline retry feedback is useful.
   */
  showFailedState?: boolean;
}

export class ActionFeedbackStore {
  #getOptions: () => ActionFeedbackOptions;
  #tooltips: ActionFeedbackTooltips;
  #runningDelay: Duration.Duration;
  #runningMinDuration: Duration.Duration;
  #completedDuration: Duration.Duration;
  #failedDuration: Duration.Duration;
  #visible;
  #showFailedState;
  #promiseToastShown = false;
  #currentPromise: Promise<unknown> | undefined;
  #inFlight = false;
  #runningSince: number | undefined;
  #runningDelayTimeout: ReturnType<typeof setTimeout> | undefined;
  #completed = $state(false);
  #failed = $state(false);
  #running = $state(false);

  constructor(options: () => ActionFeedbackOptions) {
    this.#getOptions = options;
    this.#tooltips = $derived(this.#getOptions().tooltips);
    this.#runningDelay = $derived(this.#getOptions().runningDelay ?? Duration.zero);
    this.#runningMinDuration = $derived(
      this.#getOptions().runningMinDuration ?? Duration.millis(DEFAULT_RUNNING_MIN_DURATION),
    );
    this.#completedDuration = $derived(
      this.#getOptions().completedDuration ?? Duration.millis(DEFAULT_COMPLETED_DURATION),
    );
    this.#failedDuration = $derived(
      this.#getOptions().failedDuration ?? Duration.millis(DEFAULT_FAILED_DURATION),
    );
    this.#visible = $derived(this.#getOptions().visible ?? true);
    this.#showFailedState = $derived(this.#getOptions().showFailedState ?? false);

    $effect(() => {
      if (!this.#completed) return;

      const timeout = setTimeout(() => {
        this.#completed = false;
      }, Duration.toMillis(this.#completedDuration));

      return () => clearTimeout(timeout);
    });

    $effect(() => {
      if (!this.#failed) return;

      const timeout = setTimeout(() => {
        this.#failed = false;
      }, Duration.toMillis(this.#failedDuration));

      return () => clearTimeout(timeout);
    });

    $effect(() => {
      if (this.#visible || !this.#running || this.#promiseToastShown || !this.#currentPromise)
        return;
      if (!this.#tooltips.toast) return;

      this.#promiseToastShown = true;
      toast.promise(this.#currentPromise, {
        loading: this.#tooltips.running,
        success: this.#tooltips.toast,
        error: this.#tooltips.errorToast ?? this.#tooltips.failed ?? this.#tooltips.idle,
      });
    });
  }

  get status(): ActionFeedbackStatus {
    if (this.#running) return "running";
    if (this.#completed) return "completed";
    if (this.#failed) return "failed";
    return "idle";
  }

  get running(): boolean {
    return this.#running;
  }

  get completed(): boolean {
    return this.#completed;
  }

  get failed(): boolean {
    return this.#failed;
  }

  get tooltip(): string {
    if (this.status === "failed") return this.#tooltips.failed ?? this.#tooltips.idle;
    return this.#tooltips[this.status];
  }

  /**
   * Runs arbitrary work with transient UI feedback.
   *
   * The store owns only feedback state: `running`, temporary `completed`, optional temporary `failed`,
   * and hidden-running promise toasts. It does not own TanStack/Effect mutation configuration.
   * Rejected actions are rethrown after feedback state/toasts are updated so callers keep normal error
   * handling semantics. Synchronous work is allowed, but it usually completes before the UI can paint a
   * running state and cannot switch to a hidden promise toast.
   */
  run = async <T>(action: () => Promise<T> | T): Promise<T | undefined> => {
    if (this.#inFlight) return;

    const enterRunning = () => {
      this.#runningSince = Date.now();
      this.#running = true;
    };

    const waitForMinimumRunningDuration = async () => {
      if (this.#runningSince === undefined) return;

      const remainingMs =
        Duration.toMillis(this.#runningMinDuration) - (Date.now() - this.#runningSince);
      if (remainingMs <= 0) return;

      await new Promise<void>((done) => setTimeout(done, remainingMs));
    };

    this.#completed = false;
    this.#failed = false;
    this.#promiseToastShown = false;
    this.#inFlight = true;
    this.#runningSince = undefined;

    const delayMs = Duration.toMillis(this.#runningDelay);

    if (delayMs <= 0) {
      enterRunning();
    } else {
      this.#runningDelayTimeout = setTimeout(() => {
        this.#runningDelayTimeout = undefined;
        if (this.#inFlight) enterRunning();
      }, delayMs);
    }

    try {
      const result = action();

      if (isPromiseLike(result)) {
        this.#currentPromise = result;
      }

      const awaitedResult = await result;

      await waitForMinimumRunningDuration();

      this.#completed = true;
      return awaitedResult;
    } catch (error) {
      await waitForMinimumRunningDuration();

      if (this.#showFailedState) {
        this.#failed = true;
      }

      if (this.#tooltips.errorToast && !this.#promiseToastShown) {
        toast.error(this.#tooltips.errorToast);
      }

      throw error;
    } finally {
      clearTimeout(this.#runningDelayTimeout);
      this.#runningDelayTimeout = undefined;
      this.#running = false;
      this.#inFlight = false;
      this.#currentPromise = undefined;
    }
  };
}

export const useActionFeedback = (options: () => ActionFeedbackOptions) =>
  new ActionFeedbackStore(options);
