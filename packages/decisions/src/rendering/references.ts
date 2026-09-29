import type { JSONContent } from "@tiptap/core";
import type { DecisionObjectReference } from "#schemas";
import type { ObjectReferenceResolver } from "./types";
import {
  MentionIdSchema,
  makeExternalReferenceNode,
  makeMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { Match } from "effect";

const nativeReferenceNode = (reference: DecisionObjectReference): JSONContent =>
  Match.value(reference).pipe(
    Match.when({ kind: "circle" }, (circle) =>
      makeMentionNode({
        itemType: "circle",
        id: MentionIdSchema.make(circle.referenceId),
        text: circle.label,
        emoji: circle.emoji,
      }),
    ),
    Match.when({ kind: "post" }, (post) =>
      makeMentionNode({
        itemType: "post",
        id: MentionIdSchema.make(post.referenceId),
        text: post.label,
        emoji: post.emoji,
        contextLabel: post.contextLabel,
      }),
    ),
    Match.when({ kind: "resource" }, (resource) =>
      makeExternalReferenceNode({
        provider: resource.provider,
        identifier: resource.identifier,
        url: resource.url,
        title: resource.label,
      }),
    ),
    Match.exhaustive,
  );

export const createNativeObjectReferenceResolver = (): ObjectReferenceResolver => ({
  render: nativeReferenceNode,
});

export const createTextObjectReferenceResolver = (): ObjectReferenceResolver => ({
  render: (reference) => ({ type: "text", text: `@${reference.label}` }),
});
