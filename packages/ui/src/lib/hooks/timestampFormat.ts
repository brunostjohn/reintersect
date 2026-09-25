import { m } from "@reintersect/copy/messages";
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
  // i18n-ignore: moment format token
  const date = timestamp.format(timestamp.isSame(now, "year") ? "MMM D" : "MMM D, YYYY");

  // i18n-ignore: moment format token
  return includeTime
    ? m.ui_timestamp_date_at_time({ date, time: timestamp.format("h:mmA") })
    : date;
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
    return {
      time: m.common_time_now(),
      nextUpdate: now.add(1, "minute").startOf("minute"),
    };
  }

  if (minutes < 60) {
    return {
      time: m.ui_timestamp_compact_minutes({ count: minutes }),
      nextUpdate: now.add(1, "minute").startOf("minute"),
    };
  }

  if (hours < 24) {
    return {
      time: m.ui_timestamp_compact_hours({ count: hours }),
      nextUpdate: now.add(1, "hour").startOf("hour"),
    };
  }

  if (days < 7) {
    return {
      time: m.ui_timestamp_compact_days({ count: days }),
      nextUpdate: now.add(1, "day").startOf("day"),
    };
  }

  if (weeks < 4 || months < 1) {
    return {
      time: m.ui_timestamp_compact_weeks({ count: weeks }),
      nextUpdate: now.add(1, "day").startOf("day"),
    };
  }

  if (months < 12) {
    return {
      time: m.ui_timestamp_compact_months({ count: months }),
      nextUpdate: now.add(1, "day").startOf("day"),
    };
  }

  return {
    time: m.ui_timestamp_compact_years({ count: now.diff(timestamp, "years") }),
    nextUpdate: now.add(1, "day").startOf("day"),
  };
};

const relativeTime = (options: FormatTimestampOptions) => {
  const now = momentInstance(options.currentTime);
  const timestamp = momentInstance(options.time);
  const minutes = now.diff(timestamp, "minutes");
  const hours = now.diff(timestamp, "hours");

  if (minutes < 1) {
    return { time: m.common_time_just_now(), nextUpdate: now.add(1, "minute").startOf("minute") };
  }

  if (minutes === 1) {
    return {
      time: m.ui_timestamp_a_moment_ago(),
      nextUpdate: now.add(1, "minute").startOf("minute"),
    };
  }

  if (minutes < 60) {
    return {
      time: m.ui_timestamp_minutes_ago({ count: minutes }),
      nextUpdate: now.add(1, "minute").startOf("minute"),
    };
  }

  if (hours === 1) {
    return { time: m.ui_timestamp_an_hour_ago(), nextUpdate: now.add(1, "hour").startOf("hour") };
  }

  if (hours < 24) {
    return {
      time: m.ui_timestamp_hours_ago({ count: hours }),
      nextUpdate: now.add(1, "hour").startOf("hour"),
    };
  }

  return { time: calendarTime(options), nextUpdate: undefined };
};

export const formatTimestamp = (options: FormatTimestampOptions) => {
  if (options.format === "compact") return compactTime(options);
  if (options.format === "date") return { time: calendarTime(options), nextUpdate: undefined };

  return relativeTime(options);
};
