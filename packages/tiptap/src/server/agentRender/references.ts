import type { ExternalReferenceAttrs } from "#isomorphic/index.ts";
import type { AgentReferenceView, RenderContext } from "./types.ts";
import { Match, Option, pipe, Schema } from "effect";
import { ExternalReferenceAttrsSchema } from "#isomorphic/index.ts";
import { firstPresent, presentText, selfClosingTag } from "./tags.ts";

const REFERENCE_TAG = "Reference";

const REINTERSECT_KIND_SEPARATOR = ":";

const decodeReference = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const storedKind = ({ provider, identifier }: ExternalReferenceAttrs) =>
  provider === "reintersect" ? identifier.split(REINTERSECT_KIND_SEPARATOR, 1)[0] : provider;

const staleReference = (reference: ExternalReferenceAttrs) =>
  selfClosingTag(REFERENCE_TAG, {
    kind: storedKind(reference),
    provider: reference.provider,
    identifier: reference.identifier,
    title: presentText(reference.title),
    url: reference.url,
    stale: "true",
  });

const liveReference = (reference: ExternalReferenceAttrs, view: AgentReferenceView) =>
  Match.value(view.access).pipe(
    Match.when("none", () => selfClosingTag(REFERENCE_TAG, { kind: view.kind, access: "none" })),
    Match.when("ok", () =>
      selfClosingTag(REFERENCE_TAG, {
        kind: view.kind,
        provider: reference.provider,
        identifier: reference.identifier,
        title: firstPresent([view.title, reference.title]),
        status: presentText(view.status),
        url: reference.url,
      }),
    ),
    Match.exhaustive,
  );

export const referenceTag = (attrs: unknown, { lookups }: RenderContext) =>
  Option.match(decodeReference(attrs), {
    onNone: () => "",
    onSome: (reference) =>
      pipe(
        Option.fromNullable(lookups.reference),
        Option.flatMap((find) =>
          find({
            provider: reference.provider,
            identifier: reference.identifier,
            url: reference.url,
          }),
        ),
        Option.match({
          onNone: () => staleReference(reference),
          onSome: (view) => liveReference(reference, view),
        }),
      ),
  });
