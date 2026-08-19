type Invariant = (condition: unknown, message?: string) => asserts condition;

export const invariant: Invariant = (condition, msg) => {
  if (!condition) {
    throw new Error(msg);
  }
};
