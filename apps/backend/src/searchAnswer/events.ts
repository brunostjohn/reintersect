import type { SearchAnswerEvent } from "#schema/index";
import type { SearchAnswerTextOptions } from "#searchAnswer/generation";
import { Clock, Duration, Effect, Option, Stream } from "effect";
import { searchAnswerText } from "#searchAnswer/generation";

export const SEARCH_ANSWER_SETTLE = Duration.seconds(1);

const SOURCES_FOUND: SearchAnswerEvent = { kind: "sources" };
const NO_ANSWER: SearchAnswerEvent = { kind: "none" };

export interface SearchAnswerEventsOptions extends SearchAnswerTextOptions {
  readonly receivedAt: number;
}

const settledAfter = Effect.fn("search.answer.settle")((receivedAt: number) =>
  Clock.currentTimeMillis.pipe(
    Effect.map((now) => receivedAt + Duration.toMillis(SEARCH_ANSWER_SETTLE) - now),
    Effect.flatMap((remaining) => Effect.sleep(Duration.millis(Math.max(0, remaining)))),
  ),
);

export const searchAnswerEvents = ({ receivedAt, ...options }: SearchAnswerEventsOptions) =>
  Stream.concat(
    Stream.succeed(SOURCES_FOUND),
    Stream.fromEffect(
      settledAfter(receivedAt).pipe(
        Effect.zipRight(searchAnswerText(options)),
        Effect.map(
          Option.match({
            onNone: () => NO_ANSWER,
            onSome: (answer): SearchAnswerEvent => ({ kind: "answer", answer }),
          }),
        ),
      ),
    ),
  );
