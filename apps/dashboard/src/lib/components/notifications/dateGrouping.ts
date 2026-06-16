export const getNotificationDayKey = (createdAt: Date | number | string) => {
  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);

  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};
