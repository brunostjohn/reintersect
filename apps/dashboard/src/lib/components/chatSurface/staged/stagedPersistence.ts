import { Effect, Either, Option } from "effect";

const STANDALONE_QUERY = "(display-mode: standalone)";

const isInstalled = () =>
  Either.try(() => globalThis.matchMedia(STANDALONE_QUERY).matches).pipe(
    Either.getOrElse(() => false),
  );

const grantsWithoutPrompt = (browser: Navigator) => "userAgentData" in browser || isInstalled();

export const requestPersistentStorage = Effect.gen(function* () {
  const storage = yield* Option.fromNullable(globalThis.navigator).pipe(
    Option.filter(grantsWithoutPrompt),
    Option.flatMap((browser) => Option.fromNullable(browser.storage)),
  );

  const persisted = yield* Effect.tryPromise(() => storage.persisted());

  yield* Effect.tryPromise(() => storage.persist()).pipe(Effect.when(() => !persisted));
}).pipe(
  Effect.catchTags({
    NoSuchElementException: () => Effect.void,
    UnknownException: () => Effect.void,
  }),
  Effect.withSpan("stagedStore.persist"),
);
