import type { InstallSession } from "#app/handlerClient";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectClient } from "@reintersect/sdk";
import { Effect } from "effect";
import { vi } from "vitest";
import { InstallAuth } from "#app/handlerClient";
import { ReintersectAppTransport } from "#client/auth";
import { makeEffectHandlerClient } from "#client/handler";
import { knowledgeApp, Ticket } from "./fixtures";
import {
  apiError,
  BASE_URL,
  deliverySession,
  fakeHttp,
  INSTALL_TOKEN,
  type Reply,
  type Responder,
} from "./harness";

const storedObject = {
  kind: "ticket",
  externalId: "T-1",
  title: "Fix the build",
  url: "https://tickets.example.com/T-1",
  subtitle: null,
  updatedAt: "2026-10-05T09:00:00.000Z",
  visibility: { circleIds: ["circle_1"] },
  applied: true,
};

const objectInput = {
  kind: "ticket",
  externalId: "T-1",
  title: "Fix the build",
  url: "https://tickets.example.com/T-1",
  body: "The build fails on main since the lockfile change.",
  updatedAt: new Date("2026-10-05T09:00:00.000Z"),
  visibility: { circleIds: ["circle_1"] },
} as const;

const withHost = (respond: Responder, session: InstallSession = deliverySession()) =>
  Effect.map(fakeHttp(respond), (host) => ({
    host,
    client: makeEffectHandlerClient(session),
    provide: Effect.provideService(ReintersectAppTransport, host.client),
  }));

const rejectWith = (reply: Reply) => withHost(() => reply);

describe("app client search objects", () => {
  it.effect("upserts an object and decodes the stored copy", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: { ...storedObject, serverOnly: true },
      }));

      const stored = yield* client.searchObjects.upsert(objectInput).pipe(provide);
      const requests = yield* host.requests;

      expect(stored).toStrictEqual({
        ...storedObject,
        updatedAt: new Date("2026-10-05T09:00:00.000Z"),
      });
      expect(requests).toMatchObject([
        {
          method: "PUT",
          url: `${BASE_URL}/v0/search/objects`,
          body: { ...objectInput, updatedAt: "2026-10-05T09:00:00.000Z" },
        },
      ]);
      expect(requests[0]?.headers.authorization).toBe(`Bearer ${INSTALL_TOKEN}`);
      expect(requests[0]?.headers["x-reintersect-product"]).toBe("sdk");
    }),
  );

  it.effect("sends only the fields the endpoint accepts", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: { ...storedObject, visibility: "workspace", applied: false },
      }));
      const extra = { ...objectInput, visibility: "workspace" as const, priority: "high" };

      const stored = yield* client.searchObjects.upsert(extra).pipe(provide);
      const [request] = yield* host.requests;

      expect(stored.applied).toBe(false);
      expect(request?.body).toStrictEqual({
        kind: "ticket",
        externalId: "T-1",
        title: "Fix the build",
        url: "https://tickets.example.com/T-1",
        body: "The build fails on main since the lockfile change.",
        updatedAt: "2026-10-05T09:00:00.000Z",
        visibility: "workspace",
      });
    }),
  );

  it.effect("removes an object by kind and external id", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({ status: 204 }));

      yield* client.searchObjects.remove({ kind: "ticket", externalId: "T-1" }).pipe(provide);
      const requests = yield* host.requests;

      expect(requests).toMatchObject([
        { method: "DELETE", url: `${BASE_URL}/v0/search/objects/ticket/T-1`, body: undefined },
      ]);
    }),
  );

  it.effect("rejects invalid input before sending", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: storedObject,
      }));

      const error = yield* client.searchObjects
        .upsert({ ...objectInput, url: "http://tickets.example.com/T-1" })
        .pipe(provide, Effect.flip);

      expect(error._tag).toBe("ReintersectSdkInvalidInputError");
      expect(yield* host.requests).toHaveLength(0);
    }),
  );

  it.effect("returns the endpoint's semantic errors", () =>
    Effect.gen(function* () {
      const notSearchable = yield* rejectWith({
        status: 422,
        body: apiError("ReintersectAppReferenceKindNotSearchableError", { kind: "ticket" }),
      });
      const unknownKind = yield* rejectWith({
        status: 422,
        body: apiError("ReintersectAppReferenceKindUnknownError", { kind: "ticket" }),
      });
      const unreachable = yield* rejectWith({
        status: 404,
        body: apiError("ReintersectAppCircleNotFoundError", { circleIds: ["circle_1"] }),
      });
      const scope = yield* rejectWith({
        status: 403,
        body: apiError("ReintersectAppScopeMissingError", { scope: "search:write" }),
      });

      const errors = yield* Effect.all([
        notSearchable.client.searchObjects
          .upsert(objectInput)
          .pipe(notSearchable.provide, Effect.flip),
        unknownKind.client.searchObjects.upsert(objectInput).pipe(unknownKind.provide, Effect.flip),
        unreachable.client.searchObjects.upsert(objectInput).pipe(unreachable.provide, Effect.flip),
        scope.client.searchObjects
          .remove({ kind: "ticket", externalId: "T-1" })
          .pipe(scope.provide, Effect.flip),
      ]);

      expect(errors).toMatchObject([
        { _tag: "ReintersectAppReferenceKindNotSearchableError", kind: "ticket" },
        { _tag: "ReintersectAppReferenceKindUnknownError" },
        { _tag: "ReintersectAppCircleNotFoundError", circleIds: ["circle_1"] },
        { _tag: "ReintersectAppScopeMissingError", scope: "search:write" },
      ]);
    }),
  );
});

describe("app client memories", () => {
  it.effect("saves a memory and resolves on 202", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({ status: 202 }));

      yield* client.memories
        .create({
          text: "The Website project ships on Thursdays.",
          circleId: "circle_1",
          about: { memberId: "member_1" },
          source: { url: "https://tasks.example.com/projects/website", title: "Website project" },
        })
        .pipe(provide);
      yield* client.memories.create({ text: "Releases freeze on Fridays." }).pipe(provide);
      const requests = yield* host.requests;

      expect(requests.map(({ method, url, body }) => [method, url, body])).toEqual([
        [
          "POST",
          `${BASE_URL}/v0/memories`,
          {
            text: "The Website project ships on Thursdays.",
            circleId: "circle_1",
            about: { memberId: "member_1" },
            source: { url: "https://tasks.example.com/projects/website", title: "Website project" },
          },
        ],
        ["POST", `${BASE_URL}/v0/memories`, { text: "Releases freeze on Fridays." }],
      ]);
    }),
  );

  it.effect("returns rate limits and missing members as tagged errors, after one attempt", () =>
    Effect.gen(function* () {
      const limited = yield* rejectWith({
        status: 429,
        body: apiError("ReintersectApiRateLimitExceededError"),
      });
      const missing = yield* rejectWith({
        status: 404,
        body: apiError("ReintersectAppMemberNotFoundError", { memberId: "member_9" }),
      });

      const rateLimit = yield* limited.client.memories
        .create({ text: "Ships on Thursdays." })
        .pipe(limited.provide, Effect.flip);
      const member = yield* missing.client.memories
        .create({ text: "Ships on Thursdays.", about: { memberId: "member_9" } })
        .pipe(missing.provide, Effect.flip);

      expect(rateLimit._tag).toBe("ReintersectApiRateLimitExceededError");
      expect(member._tag).toBe("ReintersectAppMemberNotFoundError");
      expect(yield* limited.host.requests).toHaveLength(1);
    }),
  );

  it.effect("lets the hosted gateway add the token", () =>
    Effect.gen(function* () {
      const hosted: InstallSession = {
        installId: "inst_hosted",
        baseUrl: BASE_URL,
        auth: InstallAuth.Hosted(),
      };
      const { client, host, provide } = yield* withHost(() => ({ status: 202 }), hosted);

      yield* client.memories.create({ text: "Ships on Thursdays." }).pipe(provide);
      const [request] = yield* host.requests;

      expect(request?.headers.authorization).toBeUndefined();
      expect(request?.headers["reintersect-install-request"]).toBe("inst_hosted");
    }),
  );
});

describe("createReintersectClient search objects and memories", () => {
  it("returns { data, error } with the install token", async () => {
    const authorizations: Array<string | null> = [];
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    const fetch = vi.fn<typeof globalThis.fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      authorizations.push(request.headers.get("authorization"));

      return Promise.resolve(
        request.method === "PUT"
          ? json(200, storedObject)
          : json(403, apiError("ReintersectAppScopeMissingError", { scope: "memories:write" })),
      );
    });
    const reintersect = createReintersectClient(knowledgeApp, {
      token: "reiapp_token",
      baseUrl: BASE_URL,
      fetch,
    });

    const upserted = await reintersect.searchObjects.upsert({ ...objectInput, kind: Ticket.kind });
    const saved = await reintersect.memories.create({ text: "Ships on Thursdays." });

    expect(upserted).toEqual({
      data: { ...storedObject, updatedAt: new Date("2026-10-05T09:00:00.000Z") },
      error: null,
    });
    expect(saved.data).toBeNull();
    expect(saved.error).toMatchObject({
      _tag: "ReintersectAppScopeMissingError",
      scope: "memories:write",
    });
    expect(authorizations).toEqual(["Bearer reiapp_token", "Bearer reiapp_token"]);
  });
});
