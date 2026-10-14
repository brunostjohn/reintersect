import { FetchHttpClient, HttpBody, HttpClient } from "@effect/platform";
import { SearchAnswerEventSchema } from "@reintersect/backend/schema";
import { Effect, Layer, Option, Schema, Stream } from "effect";
import { API_URL } from "$lib/constants";
import { runSearch } from "$lib/effect/askSearch";
import { withProductHeader } from "$lib/product";

const NO_CONTENT = 204;
const SSE_DATA = "data: ";

const AnswerHttpClient = FetchHttpClient.layer.pipe(
  Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
);

interface AskSearchAnswerOptions {
  readonly query: string;
  readonly signal: AbortSignal;
  readonly onSources: () => void;
}

const answerEvents = (query: string) =>
  Effect.gen(function* () {
    const client = withProductHeader(HttpClient.filterStatusOk(yield* HttpClient.HttpClient));

    const response = yield* client.post(`${API_URL}/search/answer/stream`, {
      body: HttpBody.unsafeJson({ query }),
    });

    if (response.status === NO_CONTENT) return Stream.empty;

    return response.stream.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.filterMap((line) =>
        line.startsWith(SSE_DATA) ? Option.some(line.slice(SSE_DATA.length)) : Option.none(),
      ),
      Stream.mapEffect(Schema.decode(Schema.parseJson(SearchAnswerEventSchema))),
    );
  }).pipe(Stream.unwrap);

export const askSearchAnswer = ({ query, signal, onSources }: AskSearchAnswerOptions) =>
  runSearch(
    answerEvents(query).pipe(
      Stream.tap((event) => Effect.when(Effect.sync(onSources), () => event.kind === "sources")),
      Stream.filterMap((event) =>
        event.kind === "answer" ? Option.some(event.answer) : Option.none(),
      ),
      Stream.runHead,
      Effect.map(Option.getOrNull),
      Effect.provide(AnswerHttpClient),
      Effect.withSpan("search.answer.ask"),
    ),
    signal,
  );
