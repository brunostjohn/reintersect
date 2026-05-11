type Invariant = (condition: unknown, message?: string) => asserts condition;

export const invariant: Invariant = (condition: unknown, msg?: string) => {
  if (!condition) {
    throw new Error(msg);
  }
};
