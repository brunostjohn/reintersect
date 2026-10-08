import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import {
  REINTERSECT_REFERENCE_LABELS,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema";
import { parseLinearTargetUrl } from "@reintersect/effect/schema/externalReferences";
import { ReferenceCard } from "@reintersect/tiptap/react-native";
import { Match, Schema } from "effect";
import { useLiveReference } from "./useLiveReference";

const linearKind = (url: string) => {
  const target = parseLinearTargetUrl(url);
  const kind = target && "kind" in target ? target.kind : undefined;

  return kind === "project" || kind === "cycle" ? kind : "issue";
};

const isReintersectKind = Schema.is(ReintersectReferenceKindSchema);

const reintersectNoun = (identifier: string) => {
  const kind = identifier.slice(0, identifier.indexOf(":"));

  return REINTERSECT_REFERENCE_LABELS[isReintersectKind(kind) ? kind : "post"].toLowerCase();
};

const removedNote = (attrs: ExternalReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.when("github", () => m.editor_references_github_removed()),
    Match.when("granola", () => m.editor_references_granola_removed()),
    Match.when("linear", () => m.editor_references_linear_removed({ kind: linearKind(attrs.url) })),
    Match.when("reintersect", () =>
      m.editor_references_reintersect_removed({ noun: reintersectNoun(attrs.identifier) }),
    ),
    Match.orElse(() => m.editor_references_web_removed()),
  );

export const LiveReferenceCard = ({ attrs }: { attrs: ExternalReferenceAttrs }) => {
  const { title, removed, description, image } = useLiveReference(attrs);

  if (removed) {
    return <ReferenceCard attrs={attrs} title={title} removedNote={removedNote(attrs)} />;
  }

  return <ReferenceCard attrs={attrs} title={title} description={description} image={image} />;
};
