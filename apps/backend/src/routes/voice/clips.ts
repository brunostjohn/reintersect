import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { NotFoundError } from "@reintersect/effect/errors";
import { Voiceprints } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { loadReadableClip, memoClipRange, STORED_CLIP_PREFIX } from "./clipAccess";
import { withVoiceInfrastructureErrors } from "./errors";
import { getOwnVoice } from "./ownVoice";
import { listReadableSpeakerClips } from "./speakerClips";

const CLIP_CACHE_CONTROL = "private, no-store";

export const VoiceApiLive = HttpApiBuilder.group(Api, "Voice", (handlers) =>
  handlers
    .handle(
      "getVoiceClip",
      Effect.fn("voice.getClip")(function* ({ path: { clipId } }) {
        const { member, org } = yield* CurrentPaid;
        const voiceprints = yield* Voiceprints;

        const clipKey = yield* loadReadableClip({
          clipId,
          memberId: member.id,
          organizationId: org.id,
        });

        if (clipKey.startsWith(STORED_CLIP_PREFIX)) {
          const url = yield* voiceprints.clipUrl(clipKey);

          return HttpServerResponse.redirect(url, {
            status: 302,
            headers: { "Cache-Control": CLIP_CACHE_CONTROL },
          });
        }

        return yield* Option.match(memoClipRange(clipKey), {
          onNone: () => Effect.fail(new NotFoundError({ message: "Voice clip not found" })),
          onSome: Effect.succeed,
        });
      }, withVoiceInfrastructureErrors),
    )
    .handle(
      "listVoiceSpeakerClips",
      Effect.fn("voice.listSpeakerClips")(function* ({ urlParams }) {
        const { member, org } = yield* CurrentPaid;

        return yield* listReadableSpeakerClips({
          owner: urlParams,
          memberId: member.id,
          organizationId: org.id,
        });
      }, withVoiceInfrastructureErrors),
    )
    .handle("getOwnVoice", () => getOwnVoice),
).pipe(Layer.provide(PaidMiddlewareLive));
