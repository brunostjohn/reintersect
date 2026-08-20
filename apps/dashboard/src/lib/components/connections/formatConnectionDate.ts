const CONNECTION_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const toEpochMillis = (value: string) => {
  const epochMillis = Date.parse(value);

  return Number.isFinite(epochMillis) ? epochMillis : null;
};

export const formatConnectionDate = (value: string) => {
  const epochMillis = toEpochMillis(value);

  return epochMillis === null ? null : CONNECTION_DATE_FORMATTER.format(epochMillis);
};
