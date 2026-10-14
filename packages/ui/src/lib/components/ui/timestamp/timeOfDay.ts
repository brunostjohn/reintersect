const timeOfDayFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

export const timeOfDay = (time: Date) => timeOfDayFormatter.format(time);
