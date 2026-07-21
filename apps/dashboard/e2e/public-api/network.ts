import { Effect, Ref } from "effect";

export const makeCountingFetch = () => {
  const count = Effect.runSync(Ref.make(0));
  const fetchImplementation: typeof globalThis.fetch = Object.assign(
    (
      input: Parameters<typeof globalThis.fetch>[0],
      init?: Parameters<typeof globalThis.fetch>[1],
    ) => {
      Effect.runSync(Ref.update(count, (current) => current + 1));
      return globalThis.fetch(input, init);
    },
    { preconnect: globalThis.fetch.preconnect },
  );

  return {
    count: () => Effect.runSync(Ref.get(count)),
    fetch: fetchImplementation,
  };
};
