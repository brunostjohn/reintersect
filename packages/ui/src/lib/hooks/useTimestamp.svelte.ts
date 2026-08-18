import momentInstance from "moment";
import { watch } from "runed";
import { onDestroy } from "svelte";

interface UseTimestampOptions {
  time: Date;
  live?: boolean;
  format?: "verbose" | "compact";
}

export class TimestampStore {
  #getOptions = $state(
    () =>
      ({
        time: new Date(),
      }) as UseTimestampOptions,
  );

  #getCompactDisplayTime = (date: string | Date, currentTime: Date) => {
    const now = momentInstance(currentTime);
    const postDate = momentInstance(date);
    const diffInMinutes = now.diff(postDate, "minutes");
    const diffInHours = now.diff(postDate, "hours");
    const diffInDays = now.diff(postDate, "days");
    const diffInWeeks = now.diff(postDate, "weeks");

    if (diffInMinutes < 1) {
      return { time: "now", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes < 60) {
      return { time: `${diffInMinutes}m`, nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInHours < 24) {
      return { time: `${diffInHours}h`, nextUpdate: now.add(1, "hour").startOf("hour") };
    }

    if (diffInDays < 7) {
      return { time: `${diffInDays}d`, nextUpdate: now.add(1, "day").startOf("day") };
    }

    if (diffInWeeks < 5) {
      return { time: `${diffInWeeks}w`, nextUpdate: now.add(1, "day").startOf("day") };
    }

    return {
      time: `${now.diff(postDate, "months")}mo`,
      nextUpdate: now.add(1, "day").startOf("day"),
    };
  };

  #getVerboseDisplayTime = (date: string | Date, currentTime: Date) => {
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
          time: postDate.format("h:mmA"),
          nextUpdate: now.add(1, "day").startOf("day"),
        };
      }

      return {
        time: `yesterday at ${postDate.format("h:mmA")}`,
        nextUpdate: now.add(1, "day").startOf("day"),
      };
    }

    if (postDate.isSame(now, "week")) {
      return { time: postDate.format("dddd \\at h:mmA"), nextUpdate: undefined };
    }

    return { time: postDate.format("MMM D, YYYY \\at h:mmA"), nextUpdate: undefined };
  };

  #currentTime: Date = $state(new Date());

  #time = $derived(this.#getOptions().time);
  #format = $derived(this.#getOptions().format ?? "verbose");

  timestampInfo = $derived(
    this.#format === "compact"
      ? this.#getCompactDisplayTime(this.#time, this.#currentTime)
      : this.#getVerboseDisplayTime(this.#time, this.#currentTime),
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
      () => [this.timestampInfo?.nextUpdate, this.#isLive()],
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

    this.#getOptions = options;
    this.#currentTime = new Date();

    onDestroy(() => {
      this.#clearTimeout();
    });
  }
}

export const useTimestamp = (options: () => UseTimestampOptions) => new TimestampStore(options);
