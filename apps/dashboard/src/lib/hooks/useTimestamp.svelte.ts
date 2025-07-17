// eslint-disable-next-line
import momentInstance from "moment";
import { IsInViewport, watch } from "runed";
// eslint-disable-next-line
import { onDestroy } from "svelte";

interface UseTimestampOptions<E extends HTMLElement> {
  time: Date;
  element?: E;
}

export class TimestampStore<E extends HTMLElement> {
  #getOptions = $state(
    () =>
      ({
        time: new Date(),
        element: undefined,
      }) as UseTimestampOptions<E>
  );

  #getDisplayTime = (date: string | Date, currentTime: Date) => {
    const now = momentInstance(currentTime);
    const postDate = momentInstance(date);
    const diffInMinutes = now.diff(postDate, "minutes");
    const diffInHours = now.diff(postDate, "hours");

    if (diffInMinutes < 1) {
      return { time: "just now", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes === 1) {
      return { time: "a moment ago", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes < 60) {
      return {
        time: `${diffInMinutes} minutes ago`,
        nextUpdate: now.add(1, "minute").startOf("minute"),
      };
    }

    if (diffInHours === 1) {
      return { time: "an hour ago", nextUpdate: now.add(1, "hour").startOf("hour") };
    }

    if (diffInHours <= 3) {
      return {
        time: `${diffInHours} hours ago`,
        nextUpdate: now.add(1, "hour").startOf("hour"),
      };
    }

    if (diffInHours < 48) {
      if (postDate.isSame(now, "day")) {
        return {
          time: postDate.format("HH:MM"),
          nextUpdate: now.add(1, "day").startOf("day"),
        };
      }

      return {
        time: `yesterday at ${postDate.format("HH:MM")}`,
        nextUpdate: now.add(1, "day").startOf("day"),
      };
    }

    if (postDate.isSame(now, "week")) {
      return { time: postDate.format("dddd \\at HH:MM"), nextUpdate: undefined };
    }

    return { time: postDate.format("MMM D, YYYY \\at HH:MM"), nextUpdate: undefined };
  };

  #currentTime: Date = $state(new Date());
  #inViewport = new IsInViewport(() => this.element);

  timestampInfo = $derived(
    this.#inViewport.current
      ? this.#getDisplayTime(this.#getOptions().time, this.#currentTime)
      : null
  );

  time = $derived(this.timestampInfo?.time);


  element = $state<E>();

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

  constructor(options: () => UseTimestampOptions<E>, onInViewport?: () => void) {
    this.#getOptions = options;
    this.#currentTime = new Date();

    watch(
      () => this.element,
      () => {
        this.#inViewport = new IsInViewport(() => this.element);
      }
    );

    watch(
      () => this.#getOptions().element,
      () => {
        let values = this.#getOptions();
        if (values.element) {
          this.element = values.element;
        }
      }
    );

    watch(
      () => [this.#inViewport.current, this.timestampInfo?.nextUpdate],
      () => {
        this.#clearTimeout();

        if (this.#inViewport.current) {
          onInViewport?.();
        }

        if (!this.#inViewport.current || !this.timestampInfo?.nextUpdate) {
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
      }
    );

    this.#getOptions = options;
    this.#currentTime = new Date();

    onDestroy(() => {
      this.#clearTimeout();
    });
  }
}

export const useTimestamp = <E extends HTMLElement>(
  options: () => UseTimestampOptions<E>,
  onInViewport?: () => void
) => new TimestampStore<E>(options, onInViewport);
