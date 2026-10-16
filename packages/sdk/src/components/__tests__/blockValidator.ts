import { Effect, Schema } from "effect";

const VALIDATOR_MODULE = "@reintersect/tiptap/isomorphic/blockUi";

const ValidatorModuleSchema = Schema.Struct({
  validateBlockUiDocument: Schema.declare(
    (value): value is (json: unknown) => Effect.Effect<unknown, { readonly issues: unknown }> =>
      typeof value === "function",
  ),
});

export const blockTreeIssues = (tree: unknown) =>
  Effect.promise(() => import(VALIDATOR_MODULE)).pipe(
    Effect.flatMap(Schema.decodeUnknown(ValidatorModuleSchema)),
    Effect.orDie,
    Effect.flatMap(({ validateBlockUiDocument }) =>
      validateBlockUiDocument(tree).pipe(
        Effect.match({ onFailure: ({ issues }) => issues, onSuccess: () => "valid" }),
      ),
    ),
  );
