import { Array } from "effect";

const FLAG_PREFIX = "--";

export interface EvalFlags {
  readonly positionals: ReadonlyArray<string>;
  readonly flags: ReadonlyMap<string, string>;
}

export const parseEvalFlags = (paths: ReadonlyArray<string>): EvalFlags => {
  const [positionals, tokens] = Array.partition(paths, (value) => value.startsWith(FLAG_PREFIX));

  return {
    positionals,
    flags: new Map(
      Array.map(tokens, (token) => {
        const separator = token.indexOf("=");

        return separator === -1
          ? ([token.slice(FLAG_PREFIX.length), "true"] as const)
          : ([token.slice(FLAG_PREFIX.length, separator), token.slice(separator + 1)] as const);
      }),
    ),
  };
};
