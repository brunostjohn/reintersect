export const objectIf = <T>(expr: boolean, obj: T | undefined): T | undefined => {
  if (!expr) return undefined;
  return obj;
};
