import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const LabeledVoiceOwner = Schema.Union(
  Schema.Struct({ callParticipantId: Schema.String }),
  Schema.Struct({ memoSpeakerId: Schema.String }),
);

export const LearnLabeledVoiceDefinition = defineJob({
  id: "learn-labeled-voice",
  payload: Schema.Struct({
    organizationId: Schema.String,
    personId: Schema.String,
    owner: LabeledVoiceOwner,
  }),
});
