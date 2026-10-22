import type { ConnectViewWebPreview } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ViewRecord } from "./viewRecords";
import {
  connectViewReferenceKey,
  parseExternalReferenceUrl,
  parseIntegrationReferenceIdentifier,
} from "@reintersect/effect/schema";
import { externalReferenceLabel } from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, Match, Option, Predicate, pipe, Record } from "effect";

const referenceKind = ({ identifier, provider, url }: ExternalReferenceAttrs) =>
  Match.value(provider).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("reintersect", () => Option.none()),
    Match.when("web", () => Option.some("page")),
    Match.when("integration", () =>
      Option.map(parseIntegrationReferenceIdentifier(identifier), ({ kind }) => kind),
    ),
    Match.orElse(() =>
      pipe(
        Option.fromNullable(parseExternalReferenceUrl(url)),
        Option.flatMap(Option.liftPredicate(Predicate.hasProperty("kind"))),
        Option.map(({ kind }) => kind),
        Option.filter(Predicate.isString),
      ),
    ),
  );

export interface ViewReferencesOptions {
  readonly references: ReadonlyArray<ExternalReferenceAttrs>;
  readonly previews: HashMap.HashMap<string, ConnectViewWebPreview>;
  readonly records: HashMap.HashMap<string, ViewRecord>;
}

export const viewReferences = ({ references, previews, records }: ViewReferencesOptions) =>
  Record.fromEntries(
    Array.filterMap(references, (attrs) =>
      Option.map(referenceKind(attrs), (kind) => {
        const key = connectViewReferenceKey(attrs);

        return [
          key,
          {
            provider: attrs.provider,
            kind,
            title: attrs.title ?? externalReferenceLabel(attrs),
            url: attrs.url,
            identifier: attrs.identifier,
            ...Option.match(HashMap.get(previews, key), {
              onNone: () => ({}),
              onSome: (preview) => ({ preview }),
            }),
            ...Option.match(HashMap.get(records, key), {
              onNone: () => ({}),
              onSome: (record) => ({ record }),
            }),
          },
        ] as const;
      }),
    ),
  );
