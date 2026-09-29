import type { SourceMaterial, SourceMaterialPart } from "#services/decisionSourceMaterial/types";
import type { GranolaNote, GranolaTranscriptItem } from "#services/granola/index";
import { Array, Option, pipe } from "effect";
import { granolaNoteRef } from "#schema/connectorEvents";
import { granolaShareUrl } from "#schema/externalReferences/granola";
import { sourceMaterialText } from "#services/decisionSourceMaterial/types";
import { meetingUrl } from "#services/workspaceIntegrations/adapters/granola/note";

export interface GranolaNoteMaterialOptions {
  readonly note: GranolaNote;
  readonly transcript: readonly GranolaTranscriptItem[];
}

const speakerName = (item: GranolaTranscriptItem) =>
  sourceMaterialText(item.speaker.name) ??
  sourceMaterialText(item.speaker.attribution) ??
  sourceMaterialText(item.speaker.diarization_label) ??
  item.speaker.source;

const transcriptText = (transcript: readonly GranolaTranscriptItem[]) =>
  pipe(
    transcript,
    Array.filterMap((item) =>
      Option.map(
        Option.fromNullable(sourceMaterialText(item.text)),
        (text) => `${speakerName(item)}: ${text}`,
      ),
    ),
    Array.join("\n"),
  );

export const granolaNoteMaterial = ({ note, transcript }: GranolaNoteMaterialOptions) => {
  const url = meetingUrl(note);
  const author = sourceMaterialText(note.owner.name);
  const summary = Option.map(
    Option.fromNullable(
      sourceMaterialText(note.summary_markdown) ?? sourceMaterialText(note.summary_text),
    ),
    (text): SourceMaterialPart => ({
      partId: "summary",
      kind: "summary",
      author,
      bot: false,
      url,
      text,
      createdAt: note.created_at,
    }),
  );
  const spoken = Option.map(
    Option.fromNullable(sourceMaterialText(transcriptText(transcript))),
    (text): SourceMaterialPart => ({
      partId: "transcript",
      kind: "transcript",
      author: null,
      bot: false,
      url,
      text,
      createdAt: note.created_at,
    }),
  );

  return {
    parts: [...Option.toArray(summary), ...Option.toArray(spoken)],
    omittedKinds: [],
    canonicalLink: {
      provider: "Granola",
      externalRef: granolaNoteRef(note.id),
      url: granolaShareUrl(note.id),
    },
  } satisfies SourceMaterial;
};
