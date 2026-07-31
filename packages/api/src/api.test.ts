import type { HttpApiClient, HttpApiError } from "@effect/platform";
import type { Effect } from "effect";
import type {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotOwnedError,
  ReintersectApiUnknownError,
  ReintersectApiUnsafeLinkError,
} from "./errors";
import { Array, pipe } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import { ReintersectApi } from "./api";
import { ReintersectApiReadMiddleware, ReintersectApiWriteMiddleware } from "./server";

describe("ReintersectApi", () => {
  it("exports the twelve MVP routes", () => {
    const routes = pipe(
      Object.values(ReintersectApi.groups),
      Array.flatMap((group) =>
        pipe(
          Object.values(group.endpoints),
          Array.map((endpoint) => [
            endpoint.method,
            endpoint.path,
            `${group.identifier}.${endpoint.name}`,
          ]),
        ),
      ),
    );

    expect(routes).toEqual([
      ["GET", "/v0/identity/whoami", "identity.whoami"],
      ["GET", "/v0/circles", "circles.list"],
      ["GET", "/v0/circles/:slug", "circles.get"],
      ["GET", "/v0/circles/:slug/conversations", "conversations.list"],
      ["GET", "/v0/conversations/:conversationId", "conversations.get"],
      ["GET", "/v0/conversations/:conversationId/replies", "replies.list"],
      ["GET", "/v0/replies/:replyId/subreplies", "replies.listSubreplies"],
      ["GET", "/v0/replies/:replyId", "replies.get"],
      ["POST", "/v0/conversations/:conversationId/replies", "replies.create"],
      ["PATCH", "/v0/replies/:replyId", "replies.update"],
      ["POST", "/v0/files/upload", "files.upload"],
      ["GET", "/v0/files/:fileId", "files.get"],
    ]);
  });

  it("uses bearer read and write middleware", () => {
    expect(ReintersectApiReadMiddleware.security.bearer._tag).toBe("Bearer");
    expect(ReintersectApiWriteMiddleware.security.bearer._tag).toBe("Bearer");
    expect([...ReintersectApi.groups.replies.endpoints.create.middlewares]).toContain(
      ReintersectApiWriteMiddleware,
    );
  });

  it("keeps generated mutation errors operation-specific", () => {
    type Client = HttpApiClient.Client<
      (typeof ReintersectApi.groups)[string],
      HttpApiError.HttpApiDecodeError,
      never
    >;
    type Failure<Method> = Method extends (
      ...arguments_: ReadonlyArray<never>
    ) => Effect.Effect<unknown, infer Error, unknown>
      ? Error
      : never;
    type CreateError = Failure<Client["replies"]["create"]>;
    type UpdateError = Failure<Client["replies"]["update"]>;

    expectTypeOf<
      Extract<CreateError, ReintersectApiConversationNotFoundError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<Extract<CreateError, ReintersectApiUnsafeLinkError>>().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<CreateError, ReintersectApiCircleMentionUnavailableError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<Extract<CreateError, ReintersectApiReplyNotOwnedError>>().toEqualTypeOf<never>();
    expectTypeOf<
      Extract<UpdateError, ReintersectApiReplyNotOwnedError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<UpdateError, ReintersectApiCircleMentionUnavailableError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["identity"]["whoami"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["circles"]["list"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["circles"]["get"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["conversations"]["list"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["conversations"]["get"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["replies"]["list"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["replies"]["listSubreplies"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["replies"]["get"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<Extract<CreateError, ReintersectApiUnknownError>>().not.toEqualTypeOf<never>();
    expectTypeOf<Extract<UpdateError, ReintersectApiUnknownError>>().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["files"]["upload"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
    expectTypeOf<
      Extract<Failure<Client["files"]["get"]>, ReintersectApiUnknownError>
    >().not.toEqualTypeOf<never>();
  });
});
