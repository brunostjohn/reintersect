import type { ListeningCall, RoomSession } from "./types";
import type { MeetingVoices } from "./voiceTypes";
import {
  VoiceIdentityEnabledConfig,
  VoiceServiceEndpointConfig,
} from "@reintersect/effect/services";
import { Config, Effect, Option } from "effect";
import { makePersonalWords } from "./dedupe";
import { evalCaptureEnabledFor } from "./evalCapture";
import { makeMeetingSpeakers } from "./meetingSpeakers";
import { makeSpeakerCandidates } from "./speakerCandidates";
import { makeTrackModes } from "./trackMode";
import { makeVoiceGenerations } from "./voiceGenerations";

export const voiceIdentityAvailable = Effect.all([
  VoiceIdentityEnabledConfig,
  Config.option(VoiceServiceEndpointConfig),
]).pipe(
  Effect.map(([enabled, endpoint]) => enabled && Option.isSome(endpoint)),
  Effect.orElseSucceed(() => false),
);

export interface MeetingVoicesOptions {
  readonly call: ListeningCall;
  readonly session: RoomSession;
  readonly timelineOriginMs: number;
}

export const makeMeetingVoices = Effect.fn("calls.live.meetingVoices")(function* ({
  call,
  session,
  timelineOriginMs,
}: MeetingVoicesOptions) {
  const enabled = yield* voiceIdentityAvailable;
  const evalCapture = yield* evalCaptureEnabledFor(call.organizationId);
  const modes = yield* makeTrackModes;
  const words = yield* makePersonalWords;
  const candidates = yield* makeSpeakerCandidates({
    callId: call.callId,
    organizationId: call.organizationId,
    teamId: Option.map(call.circle, ({ teamId }) => teamId),
  });
  const speakers = yield* makeMeetingSpeakers({
    callId: call.callId,
    session,
    candidates,
    words,
  });
  const generations = yield* makeVoiceGenerations(call.callId);

  yield* Effect.annotateCurrentSpan({
    "call.voice_identity": enabled,
    "call.voice_eval_capture": evalCapture,
  });

  return {
    enabled,
    evalCapture,
    organizationId: call.organizationId,
    callId: call.callId,
    timelineOriginMs,
    modes,
    words,
    speakers,
    candidates,
    generations,
  } satisfies MeetingVoices;
});
