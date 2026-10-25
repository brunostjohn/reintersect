import { PrismaService } from "@reintersect/database";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import {
  type LabeledVoiceOwner,
  LearnLabeledVoiceDefinition,
} from "#jobDefinitions/learnLabeledVoice";
import { implementJob } from "#lib/jobs/index";

const labeledPersonOf = Effect.fn("voice.labeledPersonOf")(function* (
  owner: typeof LabeledVoiceOwner.Type,
) {
  const db = yield* PrismaService;

  if ("callParticipantId" in owner) {
    const voice = yield* db.callParticipant.findFirst({
      where: { id: owner.callParticipantId, voiceResolution: "labeled" },
      select: { personId: true },
    });

    return Option.fromNullable(voice?.personId);
  }

  const speaker = yield* db.voiceMemoSpeaker.findFirst({
    where: { id: owner.memoSpeakerId, resolution: "labeled" },
    select: { personId: true },
  });

  return Option.fromNullable(speaker?.personId);
});

export const LearnLabeledVoice = implementJob(LearnLabeledVoiceDefinition, {
  run: Effect.fn("jobs.learnLabeledVoice")(function* ({ organizationId, personId, owner }) {
    const persons = yield* Persons;
    const voiceprints = yield* Voiceprints;

    const labeled = yield* labeledPersonOf(owner);
    const labeledRoot = yield* Effect.transposeMapOption(labeled, persons.resolve);
    const root = yield* persons.resolve(personId);

    if (!Option.exists(labeledRoot, ({ id }) => id === root.id)) {
      return yield* Effect.logInfo("Skipped learning a voice a newer label superseded", {
        personId,
      });
    }

    const promoted = yield* voiceprints.promoteSpeakerClips({
      organizationId,
      owner,
      personId: root.id,
      source: "label",
    });

    yield* Effect.annotateCurrentSpan({ "person.id": root.id, "voiceprints.promoted": promoted });
    yield* persons.suggestMerges(root.id);
  }),
  onFinalFailure: ({ organizationId, personId, owner }) =>
    Effect.logError("Gave up learning a labeled voice", { organizationId, personId, ...owner }),
});
