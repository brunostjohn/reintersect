const padTwo = (value: number) => String(value).padStart(2, "0");

const localParts = (now: number) => {
  const date = new Date(now);

  return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate() };
};

export const localDateKey = (now: number) => {
  const { year, month, day } = localParts(now);

  return `${year}-${padTwo(month + 1)}-${padTwo(day)}`;
};

export const startOfLocalDay = (now: number) => {
  const { year, month, day } = localParts(now);

  return new Date(year, month, day).getTime();
};

export const previousLocalDateKey = (dateKey: string) => {
  const [year, month, day] = dateKey.split("-").map(Number);

  return localDateKey(new Date(year, month - 1, day - 1).getTime());
};
