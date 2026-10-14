import type { ScriptEventSchema } from "./events.ts";
import { Array, Either, ParseResult, pipe, Schema } from "effect";
import { type ChatScriptEncoded, ChatScriptSchema } from "./schema.ts";
import { sortByTime } from "./timeline.ts";
import { parseTranscript } from "./transcript.ts";
import { ChatScriptInvalidError, validateScript } from "./validation.ts";

export interface ChatScriptSource extends Omit<ChatScriptEncoded, "events"> {
  readonly transcript: string;
  readonly events: ReadonlyArray<typeof ScriptEventSchema.Encoded>;
}

export const buildScript = ({ transcript, events, ...source }: ChatScriptSource) =>
  pipe(
    parseTranscript({
      transcript,
      circleId: Array.headNonEmpty(source.circles).id,
      people: source.people,
    }),
    Either.flatMap((messages) =>
      Schema.decodeUnknownEither(ChatScriptSchema)({
        ...source,
        events: sortByTime([...messages, ...events]),
      }).pipe(
        Either.mapLeft(
          (error) =>
            new ChatScriptInvalidError({
              scriptId: source.id,
              issues: [ParseResult.TreeFormatter.formatErrorSync(error)],
            }),
        ),
      ),
    ),
    Either.flatMap(validateScript),
  );

export const defineScript = (source: ChatScriptSource) =>
  Either.getOrThrowWith(buildScript(source), (error) => error);
