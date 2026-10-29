import type {
  ProvenanceMessageSourceKind,
  ProvenanceResourceSource,
} from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const resourcePartLabel = (
  part: ProvenanceResourceSource["part"],
  provider?: ProvenanceResourceSource["provider"],
) =>
  Match.value(part.kind).pipe(
    Match.when("body", () =>
      provider === "web"
        ? m.editor_provenance_resource_part_page()
        : m.editor_provenance_resource_part_description(),
    ),
    Match.when("comment", () =>
      part.author === null
        ? m.editor_provenance_resource_part_comment()
        : m.editor_provenance_resource_part_comment_by({ author: part.author }),
    ),
    Match.when("summary", () => m.editor_provenance_resource_part_summary()),
    Match.when("transcript", () => m.editor_references_granola_transcript()),
    Match.exhaustive,
  );

export const sharedInLabel = Match.type<ProvenanceMessageSourceKind>().pipe(
  Match.when("post", () => m.editor_provenance_resource_shared_in_post()),
  Match.when("reply", () => m.editor_provenance_resource_shared_in_reply()),
  Match.when("chat_message", () => m.editor_provenance_resource_shared_in_reply()),
  Match.when("dm_message", () => m.editor_provenance_resource_shared_in_reply()),
  Match.when("agent_message", () => m.editor_provenance_resource_shared_in_reply()),
  Match.when("resolution_note", () => m.editor_provenance_resource_shared_in_resolution_note()),
  Match.when("decision", () => m.editor_provenance_resource_shared_in_resolution_note()),
  Match.when("coding_session", () => m.editor_provenance_resource_shared_in_coding_session()),
  Match.exhaustive,
);
