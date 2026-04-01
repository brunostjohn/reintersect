import { Duration } from "effect";
import { resource } from "runed";
import { toast } from "svelte-sonner";

export type AsyncActionStatus = "idle" | "running" | "completed";

export interface AsyncActionOptions {
  /** The async action to perform */
  action: () => Promise<void>;
  /** Getter for whether the action UI is visible to the user */
  visible: () => boolean;
  /** Toast message to show if user stops viewing before completion */
  toastMessage: string;
  /** Duration to show "completed" state before resetting (ms) */
  completedDuration?: Duration.Duration;
}

export class AsyncActionStore {
  #toastMessage: string;
  #completedDuration: Duration.Duration;
  #visible;
  #showToastOnComplete;
  #completed = $state(false);
  #resource;

  constructor(options: AsyncActionOptions) {
    this.#toastMessage = options.toastMessage;
    this.#completedDuration = options.completedDuration ?? Duration.millis(2000);
    this.#visible = $derived(options.visible());

    this.#resource = resource(
      [() => options.action],
      async () => {
        await options.action();

        // Show toast if user stopped viewing during running
        if (this.#showToastOnComplete) {
          toast.success(this.#toastMessage);
          this.#showToastOnComplete = false;
        }

        this.#completed = true;
      },
      { lazy: true },
    );

    this.#showToastOnComplete = $derived(!this.#visible && this.#resource.loading);

    // $effect(() => {
    //   const visible = this.#visible();
    //   if (!visible && this.#resource.loading) {
    //     this.#showToastOnComplete = true;
    //   }
    // });

    // Auto-reset after "completed" state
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

  run = async () => {
    if (this.#resource.loading) return;

    this.#completed = false;
    this.#showToastOnComplete = false;

    await this.#resource.refetch();
  };
}

export const useAsyncAction = (options: AsyncActionOptions) => new AsyncActionStore(options);
