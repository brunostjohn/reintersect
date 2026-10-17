export const scheduleOnRN = <A extends ReadonlyArray<unknown>>(
  callback: (...args: A) => unknown,
  ...args: A
) => {
  callback(...args);
};

export const scheduleOnUI = <A extends ReadonlyArray<unknown>>(
  callback: (...args: A) => unknown,
  ...args: A
) => {
  callback(...args);
};
