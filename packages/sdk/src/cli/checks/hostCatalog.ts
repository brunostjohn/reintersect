import type { BlockTree, TreeIssues } from "#testing/types";
import { Context, Effect, Schema } from "effect";

export class CliHostValidatorUnavailableError extends Schema.TaggedError<CliHostValidatorUnavailableError>()(
  "CliHostValidatorUnavailableError",
  { reason: Schema.Literal("signedOut", "unreachable") },
) {}

export type HostTreeValidator = (
  trees: ReadonlyArray<BlockTree>,
) => Effect.Effect<ReadonlyArray<TreeIssues>, CliHostValidatorUnavailableError>;

export interface HostCatalogShape {
  readonly validator: HostTreeValidator;
}

export class HostCatalog extends Context.Reference<HostCatalog>()(
  "@reintersect/sdk/cli/HostCatalog",
  {
    defaultValue: (): HostCatalogShape => ({
      validator: () => Effect.fail(new CliHostValidatorUnavailableError({ reason: "signedOut" })),
    }),
  },
) {}
