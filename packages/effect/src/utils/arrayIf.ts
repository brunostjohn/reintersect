export const arrayIf = <T>(expr: boolean, obj: T): T[] => {
  if (!expr) return [];
  return [obj];
};
