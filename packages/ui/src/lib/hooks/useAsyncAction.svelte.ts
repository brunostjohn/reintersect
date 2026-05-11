import { Duration } from "effect";
import { resource } from "runed";
import { toast } from "svelte-sonner";

export type AsyncActionStatus = "idle" | "running" | "completed";

const DEFAULT_COMPLETED_DURATION = 2000;

export interface AsyncActionTooltips {
  running: string;
  completed: string;
  idle: string;
  toast: string;
}

export interface AsyncActionOptions {
  /** The async action to perform */
  action: (() => Promise<void>) | (() => void);
  /** Getter for whether the action UI is visible to the user */
  visible: boolean;
  /** Toast message to show if user stops viewing before completion */
  tooltips: AsyncActionTooltips;
  /** Duration to show "completed" state before resetting (ms) */
  completedDuration?: Duration.Duration;
}

export class AsyncActionStore {
  #getOptions: () => AsyncActionOptions;
  #tooltips: AsyncActionTooltips;
  #completedDuration: Duration.Duration;
  #visible;
  #showToastOnComplete;
  #action;
  #completed = $state(false);
  #resource;

  constructor(options: () => AsyncActionOptions) {
    this.#getOptions = options;
    this.#tooltips = $derived(this.#getOptions().tooltips);
    this.#completedDuration = $derived(
      this.#getOptions().completedDuration ?? Duration.millis(DEFAULT_COMPLETED_DURATION),
    );
    this.#visible = $derived(this.#getOptions().visible);
    this.#action = $derived(this.#getOptions().action);

    this.#resource = resource(
      [() => this.#getOptions],
      async () => {
        await this.#action();

        // Show toast if user stopped viewing during running
        if (this.#showToastOnComplete) {
          toast.success(this.#tooltips.toast);
          this.#showToastOnComplete = false;
        }

        this.#completed = true;
      },
      { lazy: true },
    );

    this.#showToastOnComplete = $derived(!this.#visible && this.#resource.loading);

    $effect(() => {
      if (!this.#completed) return;

      const timeout = setTimeout(() => {
        this.#completed = false;
      }, Duration.toMillis(this.#completedDuration));

      return () => clearTimeout(timeout);
    });
  }

  get status(): AsyncActionStatus {
    if (this.#resource.loading) return "running";
    if (this.#completed) return "completed";
    return "idle";
  }

  get tooltip(): string {
    return this.#tooltips[this.status];
  }

  run = async () => {
    if (this.#resource.loading) return;

    this.#completed = false;
    this.#showToastOnComplete = false;

    await this.#resource.refetch();
  };
}

export const useAsyncAction = (options: () => AsyncActionOptions) => new AsyncActionStore(options);
