import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { CircleAgentNoteAudience, CircleAgentNoteKind } from "@reintersect/effect/schema";
import type { NotepadTurn } from "./types";
import { Array, Option, pipe } from "effect";

const PERSON_TRIGGERS: ReadonlyArray<CircleAgentTrigger> = ["explicit", "implicit"];

export const CONNECTED_NOTE_KIND_MESSAGE =
  "This circle is connected to another workspace, so you can only keep instruction notes here. Nothing was written.";

export const WORKSPACE_AUDIENCE_MESSAGE =
  "Workspace notes can only be written when this circle and every circle this conversation can draw on are public, not external and not connected. Write it again with audience circle.";

export const WORKSPACE_REWRITE_MESSAGE =
  "Workspace notes can only be rewritten when this circle and every circle this conversation can draw on are public, not external and not connected, so nothing changed. You can still change until or mark it done.";

export const INSTRUCTION_AUDIENCE_MESSAGE =
  "Instructions always stay in their circle. Write it again with audience circle.";

export const INSTRUCTION_TRIGGER_MESSAGE =
  "Instructions come from people, so you can only write or change one when a person asks you to in this turn. Nothing changed.";

export const personTriggered = (trigger: CircleAgentTrigger) =>
  Array.contains(PERSON_TRIGGERS, trigger);

export const workspaceAudienceAllowed = ({
  visibility,
  external,
  connected,
  audienceAllPublic,
}: Pick<NotepadTurn, "visibility" | "external" | "connected" | "audienceAllPublic">) =>
  visibility === "public" && !external && !connected && audienceAllPublic;

export const notepadToolOffers = ({
  trigger,
  external,
  connected,
}: Pick<NotepadTurn, "trigger" | "external" | "connected">) => {
  const schedules = personTriggered(trigger) && !external && !connected;

  return { notes: true, routines: schedules, watches: schedules };
};

interface NoteWriteRefusalOptions {
  readonly kind: CircleAgentNoteKind;
  readonly audience: CircleAgentNoteAudience;
  readonly turn: NotepadTurn;
}

export const noteWriteRefusal = ({ kind, audience, turn }: NoteWriteRefusalOptions) =>
  pipe(
    Array.make(
      [turn.connected && kind !== "instruction", CONNECTED_NOTE_KIND_MESSAGE] as const,
      [
        audience === "workspace" && !workspaceAudienceAllowed(turn),
        WORKSPACE_AUDIENCE_MESSAGE,
      ] as const,
      [kind === "instruction" && audience === "workspace", INSTRUCTION_AUDIENCE_MESSAGE] as const,
      [
        kind === "instruction" && !personTriggered(turn.trigger),
        INSTRUCTION_TRIGGER_MESSAGE,
      ] as const,
    ),
    Array.findFirst(([refuse]) => refuse),
    Option.map(([, message]) => message),
  );

interface NoteChangeRefusalOptions {
  readonly kind: CircleAgentNoteKind;
  readonly trigger: CircleAgentTrigger;
}

export const noteChangeRefusal = ({ kind, trigger }: NoteChangeRefusalOptions) =>
  Option.liftPredicate(
    INSTRUCTION_TRIGGER_MESSAGE,
    () => kind === "instruction" && !personTriggered(trigger),
  );

interface NoteRewriteRefusalOptions {
  readonly audience: CircleAgentNoteAudience;
  readonly rewritesText: boolean;
  readonly turn: NotepadTurn;
}

export const noteRewriteRefusal = ({ audience, rewritesText, turn }: NoteRewriteRefusalOptions) =>
  Option.liftPredicate(
    WORKSPACE_REWRITE_MESSAGE,
    () => rewritesText && audience === "workspace" && !workspaceAudienceAllowed(turn),
  );
