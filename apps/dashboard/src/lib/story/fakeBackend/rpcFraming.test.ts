import type { RpcClientError } from "@effect/rpc/RpcClientError";
import { FetchHttpClient } from "@effect/platform";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import { ChatImportRPC } from "@reintersect/backend/client";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { describe, expect, it } from "vitest";
import { type RpcRoute, respondToRpc, rpcRoute } from "./rpcFraming";

const EXPIRES_AT = new Date("2026-09-27T12:00:00.000Z");

const route = rpcRoute(ChatImportRPC)({
  BeginChatImport: ({ source }) =>
    Effect.succeed({
      importId: "cslackimport0001",
      authorizeUrl: source === "oauth" ? "#go" : null,
    }),
  CompleteSlackOAuth: () => Effect.fail(new ChatImportStateError({ expected: "connect" })),
  ReserveChatImportExportPart: ({ fileName }) =>
    Effect.succeed({
      partId: fileName,
      uploadUrl: "https://upload.test/part",
      expiresAt: EXPIRES_AT,
    }),
});

const fakeFetch = (target: RpcRoute) => async (input: RequestInfo | URL, init?: RequestInit) => {
  const body = await new Request(input, init).text();
  const text = await Effect.runPromise(respondToRpc(target, body));

  return new Response(text, { headers: { "content-type": "application/ndjson" } });
};

const protocol = RpcClient.layerProtocolHttp({ url: "https://api.test/rpc/chat-import" }).pipe(
  Layer.provide([FetchHttpClient.layer, RpcSerialization.layerNdjson]),
  Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fakeFetch(route) as typeof fetch)),
);

const call = <A, E>(
  run: (client: RpcClient.FromGroup<typeof ChatImportRPC, RpcClientError>) => Effect.Effect<A, E>,
) =>
  Effect.runPromiseExit(
    RpcClient.make(ChatImportRPC).pipe(
      Effect.flatMap(run),
      Effect.scoped,
      Effect.provide(protocol),
    ),
  );

describe("story RPC framing", () => {
  it("answers a request with the encoded success exit", async () => {
    const exit = await call((client) => client.BeginChatImport({ source: "oauth" }));

    expect(exit).toStrictEqual(Exit.succeed({ importId: "cslackimport0001", authorizeUrl: "#go" }));
  });

  it("decodes encoded values such as dates back into their runtime form", async () => {
    const exit = await call((client) =>
      client.ReserveChatImportExportPart({
        importId: "cslackimport0001",
        fileName: "a.zip",
        sizeBytes: 10,
      }),
    );

    expect(Exit.isSuccess(exit) && exit.value.expiresAt).toStrictEqual(EXPIRES_AT);
  });

  it("delivers typed failures as the RPC's own error", async () => {
    const exit = await call((client) => client.CompleteSlackOAuth({ handoff: "nope" }));
    const failure = Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none();

    expect(Option.getOrUndefined(failure)).toBeInstanceOf(ChatImportStateError);
  });

  it("turns a request without a story handler into a defect", async () => {
    const exit = await call((client) => client.DismissChatImport({ importId: "cslackimport0001" }));

    expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
  });

  it("frames each response as one newline-terminated Exit message", async () => {
    const body = `${JSON.stringify({
      _tag: "Request",
      id: "7",
      tag: "BeginChatImport",
      payload: { source: "export" },
      headers: [],
    })}\n`;
    const text = await Effect.runPromise(respondToRpc(route, body));

    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text)).toStrictEqual({
      _tag: "Exit",
      requestId: "7",
      exit: { _tag: "Success", value: { importId: "cslackimport0001", authorizeUrl: null } },
    });
  });
});
