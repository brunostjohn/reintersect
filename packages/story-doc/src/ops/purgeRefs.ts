import type { Node } from "@tiptap/pm/model";
import type { PurgeEvidenceRef } from "./schema.ts";
import type { PurgedRefs } from "./types.ts";
import { QUOTE_NODE_TYPE } from "@reintersect/tiptap/isomorphic/quote/attrs";
import { MessageRunSourceSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashSet, Option, Schema } from "effect";
import {
  evidenceRef,
  quoteEvidenceRef,
  referenceEvidenceRef,
  runMessageKind,
  sourceEvidenceRefs,
} from "./evidenceRefs.ts";

const MessageIdsSchema = Schema.Array(Schema.String);

const SourcesSchema = Schema.Array(Schema.Unknown);

const REFERENCE_NODE_TYPES: ReadonlySet<string> = new Set(["externalReference", "referenceBlock"]);

const refKey = ({ kind, id }: PurgeEvidenceRef) => `${kind}:${id}`;

const isPurged = (purged: PurgedRefs) => (cited: PurgeEvidenceRef) =>
  HashSet.has(purged, refKey(cited));

export const purgedRefsOf = (refs: ReadonlyArray<PurgeEvidenceRef>): PurgedRefs =>
  HashSet.fromIterable(Array.map(refs, refKey));

export const purgeSources = (purged: PurgedRefs, sources: unknown) =>
  Option.flatMap(Schema.decodeUnknownOption(SourcesSchema)(sources), (all) =>
    Option.liftPredicate(
      Array.filter(all, (source) => !Array.some(sourceEvidenceRefs(source), isPurged(purged))),
      (kept) => kept.length < all.length,
    ),
  );

const chatPurged = (purged: PurgedRefs, source: typeof MessageRunSourceSchema.Type) =>
  source.kind === "agentChat" && isPurged(purged)(evidenceRef("agentChat", source.conversationId));

export const keptRunMessages = (purged: PurgedRefs, run: Node) =>
  Option.flatMap(
    Option.all({
      source: Schema.decodeUnknownOption(MessageRunSourceSchema)(run.attrs.source),
      messageIds: Schema.decodeUnknownOption(MessageIdsSchema)(run.attrs.messageIds),
    }),
    ({ source, messageIds }) =>
      chatPurged(purged, source)
        ? Option.some(Array.empty<string>())
        : Option.liftPredicate(
            Array.filter(
              messageIds,
              (id) => !isPurged(purged)(evidenceRef(runMessageKind(source), id)),
            ),
            (kept) => kept.length < messageIds.length,
          ),
  );

export const quotePurged = (purged: PurgedRefs, node: Node) =>
  node.type.name === QUOTE_NODE_TYPE && Option.exists(quoteEvidenceRef(node), isPurged(purged));

export const referencePurged = (purged: PurgedRefs, node: Node) =>
  REFERENCE_NODE_TYPES.has(node.type.name) &&
  Option.exists(referenceEvidenceRef(node), isPurged(purged));
