import type {
  GrantedIntegrationReference,
  PushedReferenceDetailsOptions,
  PushedReferenceFields,
  StaticReferenceBlock,
} from "./types";
import { Effect, Match, Option } from "effect";
import { projectReferenceBlock } from "./blocks";
import { claimedUrl, entriesOfKind, referencePatternIndex } from "./matcher";

const field = <Key extends string, Value>(key: Key, value: Value | undefined) =>
  (value === undefined ? {} : { [key]: value }) as { readonly [K in Key]?: Value };

const patched = <Value>(current: Value | undefined, next: Value | null | undefined) =>
  next === undefined ? current : (next ?? undefined);

interface MergePushedFieldsOptions {
  readonly current: GrantedIntegrationReference;
  readonly fields: PushedReferenceFields;
  readonly url: string;
  readonly block: Option.Option<Option.Option<StaticReferenceBlock>>;
  readonly revision: number;
}

const mergePushedFields = ({
  current,
  fields,
  url,
  block,
  revision,
}: MergePushedFieldsOptions): GrantedIntegrationReference => {
  const summary = fields.summary ?? current.summary;
  const updatedAt = Option.match(Option.fromNullable(fields.updatedAt), {
    onNone: () => (fields.updatedAt === null ? undefined : current.updatedAt),
    onSome: (date) => date.toISOString(),
  });
  const blockFields = Option.match(block, {
    onNone: () => ({ ...field("block", current.block), ...field("blockText", current.blockText) }),
    onSome: Option.getOrElse(() => ({})),
  });

  return {
    provider: "integration",
    appId: current.appId,
    kind: current.kind,
    externalId: current.externalId,
    identifier: current.identifier,
    url,
    title: fields.title ?? current.title,
    description: summary,
    access: "granted",
    summary,
    ...field("subtitle", patched(current.subtitle, fields.subtitle)),
    ...field("icon", patched(current.icon, fields.icon)),
    ...field("status", patched(current.status, fields.status)),
    ...field("updatedAt", updatedAt),
    ...blockFields,
    revision,
    ...field("visibility", fields.visibility ?? current.visibility),
  };
};

export const pushedReferenceDetails = Effect.fn("appReferences.pushedDetails")(function* ({
  install,
  current,
  fields,
  version,
}: PushedReferenceDetailsOptions) {
  const entries = entriesOfKind(referencePatternIndex([install]), current);

  const block = yield* Match.value(fields.block).pipe(
    Match.when(Match.undefined, () => Effect.succeedNone),
    Match.when(Match.null, () => Effect.succeedSome(Option.none<StaticReferenceBlock>())),
    Match.orElse((rendered) => Effect.asSome(projectReferenceBlock(rendered, current))),
  );

  return mergePushedFields({
    current,
    fields,
    url: claimedUrl({ entries, fallback: current.url, url: fields.url ?? current.url }),
    block,
    revision: version,
  });
});
