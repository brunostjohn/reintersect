// eslint-disable-next-line
import momentInstance from "moment";
import { IsInViewport } from "runed";

interface UseTimestampOptions {
  time: Date;
}

export class TimestampStore<E extends HTMLElement> {
  #getOptions = $state(() => ({
    time: new Date(),
  }));

  #getDisplayTime = (date: string | Date, currentTime: Date) => {
    const now = momentInstance(currentTime);
    const postDate = momentInstance(date);
    const diffInMinutes = now.diff(postDate, "minutes");
    const diffInHours = now.diff(postDate, "hours");

    if (diffInMinutes < 1) {
      return { time: "Just now", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes === 1) {
      return { time: "A moment ago", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes < 60) {
      return {
        time: `${diffInMinutes} minutes ago`,
        nextUpdate: now.add(1, "minute").startOf("minute"),
      };
    }

    if (diffInHours === 1) {
      return { time: "An hour ago", nextUpdate: now.add(1, "hour").startOf("hour") };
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
        time: `Yesterday @ ${postDate.format("HH:MM")}`,
        nextUpdate: now.add(1, "day").startOf("day"),
      };
    }

    if (postDate.isSame(now, "week")) {
      return { time: postDate.format("dddd @ HH:MM"), nextUpdate: undefined };
    }

    return { time: postDate.format("MMM D, YYYY @ HH:MM"), nextUpdate: undefined };
  };

  #currentTime: Date = $state(new Date());
  timestampInfo = $derived.by(() => {
    return this.#getDisplayTime(this.#getOptions().time, this.#currentTime);
  });

  time: string = $derived.by(() => this.timestampInfo.time);

  element = $state<E>();
  #inViewport = new IsInViewport(() => this.element);
  #timeout: number | null = null;

  #clearTimeout = () => {
    if (this.#timeout) {
      clearTimeout(this.#timeout);
      this.#timeout = null;
    }
  };

  #updateCurrentTime() {
    this.#currentTime = new Date();
  }

  constructor(options: () => UseTimestampOptions) {
    this.#getOptions = options;
    this.#currentTime = new Date();

    $inspect("timestamp", this.timestampInfo);

    $effect(() => {
      const visible = this.#inViewport.current;
      const currentInfo = this.timestampInfo;

      this.#clearTimeout();

      if (!visible || !currentInfo.nextUpdate) {
        return;
      }

      const delay = currentInfo.nextUpdate.diff(momentInstance(), "milliseconds");

      if (delay <= 0) {
        this.#updateCurrentTime();
        return;
      }

      this.#timeout = setTimeout(() => {
        this.#updateCurrentTime();
      }, delay) as unknown as number;
    });

    $effect(() => {
      return () => {
        this.#clearTimeout();
      };
    });
  }
}

export const useTimestamp = (options: () => UseTimestampOptions) => new TimestampStore(options);
