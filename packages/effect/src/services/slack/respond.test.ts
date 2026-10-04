import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer, Ref } from "effect";
import { SlackApiError, SlackHttpStatusCause, SlackPlatformCause } from "#errors/slack";
import { Slack } from "./service";

const RESPONSE_URL = "https://hooks.slack.com/actions/T1/1234/abcd";

const MESSAGE = {
  text: "This channel is disconnected.",
  blocks: [{ type: "section", text: { type: "mrkdwn", text: "This channel is disconnected." } }],
  replaceOriginal: true,
};

type Sent = Ref.Ref<ReadonlyArray<HttpClientRequest.HttpClientRequest>>;

const responseClient = (sent: Sent, status = 200) =>
  HttpClient.make((request) =>
    Effect.as(
      Ref.update(sent, (requests) => [...requests, request]),
      HttpClientResponse.fromWeb(request, new Response("ok", { status })),
    ),
  );

const slackLayer = (httpClient: HttpClient.HttpClient, baseUrl?: string) =>
  Slack.Default.pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient)),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map(baseUrl === undefined ? [] : [["SLACK_API_BASE_URL", baseUrl]]),
        ),
      ),
    ),
  );

const sentJson = (request: HttpClientRequest.HttpClientRequest | undefined) =>
  request?.body._tag === "Uint8Array"
    ? (JSON.parse(new TextDecoder().decode(request.body.body)) as unknown)
    : null;

interface RespondCase {
  readonly url: string;
  readonly status?: number;
  readonly baseUrl?: string;
}

const respondWith = ({ url, status, baseUrl }: RespondCase) =>
  Effect.gen(function* () {
    const sent = yield* Ref.make<ReadonlyArray<HttpClientRequest.HttpClientRequest>>([]);

    const exit = yield* Effect.flatMap(Slack, (slack) =>
      slack.respond({ responseUrl: url, message: MESSAGE }),
    ).pipe(Effect.provide(slackLayer(responseClient(sent, status), baseUrl)), Effect.exit);

    return { exit, sent: yield* Ref.get(sent) };
  });

describe("Slack response URLs", () => {
  it.effect("posts an ephemeral replacement to a Slack response URL", () =>
    Effect.gen(function* () {
      const { exit, sent } = yield* respondWith({ url: RESPONSE_URL });

      expect(exit).toStrictEqual(Exit.void);
      expect(sent.map(({ method, url }) => ({ method, url }))).toStrictEqual([
        { method: "POST", url: RESPONSE_URL },
      ]);
      expect(sentJson(sent[0])).toStrictEqual({
        response_type: "ephemeral",
        replace_original: true,
        text: MESSAGE.text,
        blocks: MESSAGE.blocks,
      });
    }),
  );

  it.effect("refuses a response URL outside Slack without sending anything", () =>
    Effect.gen(function* () {
      const { exit, sent } = yield* respondWith({ url: "https://attacker.test/actions/1" });

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "responseUrl",
            cause: new SlackPlatformCause({ code: "forbidden" }),
          }),
        ),
      );
      expect(sent).toStrictEqual([]);
    }),
  );

  it.effect("accepts the fake Slack origin configured for tests", () =>
    Effect.gen(function* () {
      const { exit, sent } = yield* respondWith({
        url: "http://127.0.0.1:4999/__e2e/connect/responses/1",
        baseUrl: "http://127.0.0.1:4999",
      });

      expect(exit).toStrictEqual(Exit.void);
      expect(sent).toHaveLength(1);
    }),
  );

  it.effect("surfaces an expired response URL as its HTTP status", () =>
    Effect.gen(function* () {
      const { exit } = yield* respondWith({ url: RESPONSE_URL, status: 404 });

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "responseUrl",
            cause: new SlackHttpStatusCause({ status: 404 }),
          }),
        ),
      );
    }),
  );
});
