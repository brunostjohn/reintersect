import momentInstance from "moment";

export type TimestampFormat = "relative" | "date" | "compact";

interface FormatTimestampOptions {
  currentTime: Date;
  format: TimestampFormat;
  includeTime: boolean;
  time: Date;
}

const calendarTime = ({ currentTime, includeTime, time }: FormatTimestampOptions) => {
  const now = momentInstance(currentTime);
  const timestamp = momentInstance(time);
  const date = timestamp.format(timestamp.isSame(now, "year") ? "MMM D" : "MMM D, YYYY");

  return includeTime ? `${date} at ${timestamp.format("h:mmA")}` : date;
};

const compactTime = ({ currentTime, time }: FormatTimestampOptions) => {
  const now = momentInstance(currentTime);
  const timestamp = momentInstance(time);
  const minutes = now.diff(timestamp, "minutes");
  const hours = now.diff(timestamp, "hours");
  const days = now.diff(timestamp, "days");
  const weeks = now.diff(timestamp, "weeks");
  const months = now.diff(timestamp, "months");

  if (minutes < 1) {
    return { time: "now", nextUpdate: now.add(1, "minute").startOf("minute") };
  }

  if (minutes < 60) {
    return { time: `${minutes}m`, nextUpdate: now.add(1, "minute").startOf("minute") };
  }

  if (hours < 24) {
    return { time: `${hours}h`, nextUpdate: now.add(1, "hour").startOf("hour") };
  }

  if (days < 7) {
    return { time: `${days}d`, nextUpdate: now.add(1, "day").startOf("day") };
  }

  if (weeks < 4 || months < 1) {
    return { time: `${weeks}w`, nextUpdate: now.add(1, "day").startOf("day") };
  }

  if (months < 12) {
    return { time: `${months}mo`, nextUpdate: now.add(1, "day").startOf("day") };
  }

  return {
    time: `${now.diff(timestamp, "years")}y`,
    nextUpdate: now.add(1, "day").startOf("day"),
  };
};

const relativeTime = (options: FormatTimestampOptions) => {
  const now = momentInstance(options.currentTime);
  const timestamp = momentInstance(options.time);
  const minutes = now.diff(timestamp, "minutes");
  const hours = now.diff(timestamp, "hours");

  if (minutes < 1) {
    return { time: "just now", nextUpdate: now.add(1, "minute").startOf("minute") };
  }

  if (minutes === 1) {
    return { time: "a moment ago", nextUpdate: now.add(1, "minute").startOf("minute") };
  }

  if (minutes < 60) {
    return {
      time: `${minutes} minutes ago`,
      nextUpdate: now.add(1, "minute").startOf("minute"),
    };
  }

  if (hours === 1) {
    return { time: "an hour ago", nextUpdate: now.add(1, "hour").startOf("hour") };
  }

  if (hours < 24) {
    return { time: `${hours} hours ago`, nextUpdate: now.add(1, "hour").startOf("hour") };
  }

  return { time: calendarTime(options), nextUpdate: undefined };
};

export const formatTimestamp = (options: FormatTimestampOptions) => {
  if (options.format === "compact") return compactTime(options);
  if (options.format === "date") return { time: calendarTime(options), nextUpdate: undefined };

  return relativeTime(options);
};
