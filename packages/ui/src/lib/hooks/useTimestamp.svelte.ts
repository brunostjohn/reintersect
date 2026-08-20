import momentInstance from "moment";
import { watch } from "runed";
import { onDestroy } from "svelte";
import { formatTimestamp, type TimestampFormat } from "#lib/hooks/timestampFormat.js";

interface UseTimestampOptions {
  time: Date;
  live?: boolean;
  format?: TimestampFormat;
  includeTime?: boolean;
}

export class TimestampStore {
  #getOptions = $state(
    () =>
      ({
        time: new Date(),
      }) as UseTimestampOptions,
  );

  #currentTime: Date = $state(new Date());

  #time = $derived(this.#getOptions().time);
  #format = $derived(this.#getOptions().format ?? "relative");
  #includeTime = $derived(this.#getOptions().includeTime ?? false);

  timestampInfo = $derived(
    formatTimestamp({
      currentTime: this.#currentTime,
      format: this.#format,
      includeTime: this.#includeTime,
      time: this.#time,
    }),
  );
  time = $derived(this.timestampInfo?.time);

  #timeout: ReturnType<typeof setTimeout> | null = null;

  #clearTimeout = () => {
    if (this.#timeout) {
      clearTimeout(this.#timeout);
      this.#timeout = null;
    }
  };

  #updateCurrentTime() {
    this.#currentTime = new Date();
  }

  #isLive = () => this.#getOptions().live !== false;

  constructor(options: () => UseTimestampOptions) {
    this.#getOptions = options;
    this.#currentTime = new Date();

    watch(
      () => [this.#isLive() ? this.timestampInfo?.nextUpdate : undefined, this.#isLive()],
      () => {
        this.#clearTimeout();

        if (!this.#isLive()) {
          return;
        }

        if (!this.timestampInfo?.nextUpdate) {
          return;
        }

        const delay = this.timestampInfo.nextUpdate.diff(momentInstance(), "milliseconds");

        if (delay <= 0) {
          this.#updateCurrentTime();
          return;
        }

        this.#timeout = setTimeout(() => {
          this.#updateCurrentTime();
        }, delay);
      },
    );

    onDestroy(() => {
      this.#clearTimeout();
    });
  }
}

export const useTimestamp = (options: () => UseTimestampOptions) => new TimestampStore(options);
