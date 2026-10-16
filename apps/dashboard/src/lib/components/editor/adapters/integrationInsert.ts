import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import type { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Match, Option, Predicate, Record } from "effect";
import { IntegrationBlocksRPCClient } from "$lib/effect";

export type IntegrationPropsPrimitive = string | number | boolean;

export interface IntegrationInsertRequest {
  readonly installId: string;
  readonly blockType: string;
  readonly target: IntegrationInsertTarget;
  readonly appName: string;
}

interface InsertIntegrationBlockOptions {
  readonly request: IntegrationInsertRequest;
  readonly props: Readonly<Record<string, IntegrationPropsPrimitive>>;
  readonly previews: IntegrationBlockPreviews;
}

export type IntegrationInsertOutcome =
  | { readonly _tag: "Inserted"; readonly attrs: IntegrationBlockAttrs }
  | {
      readonly _tag: "Invalid";
      readonly message: string;
      readonly issues: Readonly<Record<string, string>>;
    }
  | { readonly _tag: "Failed"; readonly message: string };

interface PropsIssue {
  readonly path: ReadonlyArray<string | number>;
  readonly problem: string;
}

const issueLine = (problem: string) =>
  Match.value(problem).pipe(
    Match.when("missing", () => m.integration_blocks_props_required()),
    Match.when("mistyped", () => m.integration_blocks_props_mistyped()),
    Match.orElse(() => m.integration_blocks_props_invalid_value()),
  );

const issuesByField = (issues: ReadonlyArray<PropsIssue>) =>
  Record.fromEntries(
    Array.filterMap(issues, ({ path, problem }) =>
      Option.map(Option.filter(Array.head(path), Predicate.isString), (key) => [
        key,
        issueLine(problem),
      ]),
    ),
  );

const failed = (message: string): IntegrationInsertOutcome => ({ _tag: "Failed", message });

export const insertIntegrationBlock = ({
  request,
  props,
  previews,
}: InsertIntegrationBlockOptions) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    const inserted = yield* client.InsertIntegrationBlock({
      installId: request.installId,
      blockType: request.blockType,
      props,
      target: request.target,
    });

    previews.remember({
      blockId: inserted.attrs.blockId,
      revision: inserted.revision,
      summary: inserted.attrs.summary,
      tree: inserted.tree,
    });

    return { _tag: "Inserted", attrs: inserted.attrs } satisfies IntegrationInsertOutcome;
  }).pipe(
    Effect.catchTags({
      IntegrationBlockPropsInvalidError: ({ issues }) =>
        Effect.succeed<IntegrationInsertOutcome>({
          _tag: "Invalid",
          message: m.integration_blocks_insert_props_invalid(),
          issues: issuesByField(issues),
        }),
      IntegrationBlockInsertFailedError: ({ reason }) =>
        Effect.succeed(
          failed(
            reason === "unavailable"
              ? m.integration_blocks_insert_unavailable({ app: request.appName })
              : m.integration_blocks_insert_failed({ app: request.appName }),
          ),
        ),
      ConnectCircleReadOnlyError: () =>
        Effect.succeed(failed(m.integration_blocks_insert_read_only())),
    }),
    Effect.catchAll((error) =>
      Effect.logWarning("Inserting an integration block failed", { error }).pipe(
        Effect.as(failed(m.integration_blocks_insert_failed({ app: request.appName }))),
      ),
    ),
  );
