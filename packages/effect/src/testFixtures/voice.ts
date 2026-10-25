import type {
  DiarizationEvent,
  DiarizationResult,
  EmbeddingResult,
  VoiceServiceError,
} from "#services/voice/types";
import { Array, Effect, type Exit, Layer, Option, Ref, Stream } from "effect";
import { SpeakerDiarization, SpeakerEmbedding } from "#services/voice/types";

export interface ScriptedDiarizationStream {
  readonly events: ReadonlyArray<DiarizationEvent>;
  readonly failure?: VoiceServiceError;
}

export interface SpeakerEmbeddingScript {
  readonly embeddings: ReadonlyArray<Exit.Exit<EmbeddingResult, VoiceServiceError>>;
}

export interface SpeakerDiarizationScript {
  readonly diarizations?: ReadonlyArray<Exit.Exit<DiarizationResult, VoiceServiceError>>;
  readonly streams?: ReadonlyArray<Exit.Exit<ScriptedDiarizationStream, VoiceServiceError>>;
}

interface ScriptCursorOptions<A> {
  readonly label: string;
  readonly entries: ReadonlyArray<Exit.Exit<A, VoiceServiceError>>;
}

const scriptCursor = <A>({ label, entries }: ScriptCursorOptions<A>) =>
  Effect.map(Ref.make(0), (cursor) =>
    Ref.getAndUpdate(cursor, (index) => index + 1).pipe(
      Effect.flatMap((index) =>
        Option.match(Array.get(entries, index), {
          onNone: () => Effect.dieMessage(`${label} script has no entry ${index}`),
          onSome: (entry) => entry,
        }),
      ),
    ),
  );

const scriptedEvents = ({ events, failure }: ScriptedDiarizationStream) =>
  Stream.fromIterable(events).pipe(
    Stream.concat(
      Option.match(Option.fromNullable(failure), {
        onNone: () => Stream.empty,
        onSome: Stream.fail,
      }),
    ),
  );

export const scriptedSpeakerEmbedding = ({ embeddings }: SpeakerEmbeddingScript) =>
  Layer.effect(
    SpeakerEmbedding,
    Effect.gen(function* () {
      const next = yield* scriptCursor({ label: "SpeakerEmbedding", entries: embeddings });

      return { embed: () => next };
    }),
  );

export const scriptedSpeakerDiarization = ({
  diarizations = [],
  streams = [],
}: SpeakerDiarizationScript) =>
  Layer.effect(
    SpeakerDiarization,
    Effect.gen(function* () {
      const nextDiarization = yield* scriptCursor({
        label: "SpeakerDiarization.diarize",
        entries: diarizations,
      });
      const nextStream = yield* scriptCursor({
        label: "SpeakerDiarization.stream",
        entries: streams,
      });

      return {
        warm: Effect.void,
        diarize: () => nextDiarization,
        stream: () =>
          Effect.map(nextStream, (script) => ({
            send: () => Effect.void,
            finish: Effect.void,
            events: scriptedEvents(script),
          })),
      };
    }),
  );
