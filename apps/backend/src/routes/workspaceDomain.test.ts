import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { WorkspaceDomainRPC } from "#rpc";
import { WorkspaceDomainRPCLive } from "./workspaceDomain";

vi.mock("#db", () => ({ createRedis: () => undefined, redis: undefined }));

const PLACEHOLDER_FAVICON = new Uint8Array(64).fill(3);

interface ContextOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly role: string;
  readonly email: string;
}

type TestHandler<A> = (input: A) => Effect.Effect<unknown, { readonly _tag: string }>;

const context = (options: ContextOptions) =>
  Layer.succeed(CurrentOrgAndMember, {
    member: {
      id: options.memberId,
      userId: options.userId,
      organizationId: REINTERSECT_ORG_ID,
      role: options.role,
    },
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    user: { id: options.userId, email: options.email },
    session: { userId: options.userId, activeOrganizationId: REINTERSECT_ORG_ID },
  } as never);

const owner = context({
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  role: "owner",
  email: "owner@acme.test",
});

const admin = context({
  memberId: AUSTIN_MEMBER_ID,
  userId: AUSTIN_USER_ID,
  role: "admin",
  email: "admin@acme.test",
});

const stubHttpClient = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(PLACEHOLDER_FAVICON, { headers: { "content-type": "image/png" } }),
      ),
    ),
  ),
);

const run = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  current: Layer.Layer<CurrentOrgAndMember>,
) => {
  const services = Layer.mergeAll(createServerTestLayer({ seed: true }), stubHttpClient);
  const handlers = WorkspaceDomainRPCLive.pipe(Layer.provide(services));

  return effect.pipe(Effect.provide(Layer.mergeAll(handlers, services, current)));
};

const call = <A>(name: Parameters<typeof WorkspaceDomainRPC.accessHandler>[0], payload: A) =>
  WorkspaceDomainRPC.accessHandler(name).pipe(
    Effect.flatMap((handler) => (handler as never as TestHandler<A>)(payload)),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.match(exit, {
    onFailure: (cause) => Option.getOrNull(Cause.failureOption(cause)),
    onSuccess: () => null,
  });

const readWorkspace = Effect.fn("test.readWorkspace")(function* () {
  const db = yield* PrismaService;

  return yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
    select: { emailDomain: true, letUsersJoinByDomain: true },
  });
});

describe("WorkspaceDomainRPC", () => {
  it.effect("lets the owner claim a domain that matches their email", () =>
    run(
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const claimed = yield* call("ClaimWorkspaceDomain", {
          domain: "acme.test",
          autoJoin: true,
        });
        const stored = yield* readWorkspace();
        const captured = yield* posthog.getCapturedEvents;

        expect(claimed).toStrictEqual({ domain: "acme.test" });
        expect(stored.emailDomain).toBe("acme.test");
        expect(stored.letUsersJoinByDomain).toBe(true);
        expect(captured).toMatchObject([
          {
            event: "workspace_domain_claimed",
            distinctId: BRUNO_USER_ID,
            groups: { organization: REINTERSECT_ORG_ID },
            properties: { domain: "acme.test", auto_join: true },
          },
        ]);
      }),
      owner,
    ),
  );

  it.effect("refuses a claim from an admin who is not the owner", () =>
    run(
      Effect.gen(function* () {
        const exit = yield* call("ClaimWorkspaceDomain", {
          domain: "acme.test",
          autoJoin: true,
        }).pipe(Effect.exit);
        const stored = yield* readWorkspace();

        expect(Exit.isFailure(exit)).toBe(true);
        expect(failureOf(exit)).toMatchObject({
          _tag: "NotWorkspaceOwner",
          message: "Only the workspace owner can manage its domain",
        });
        expect(stored.emailDomain).toBeNull();
      }),
      admin,
    ),
  );

  it.effect("previews a public domain as unclaimable", () =>
    run(
      Effect.gen(function* () {
        const preview = yield* call("PreviewWorkspaceDomain", { domain: "gmail.com" });

        expect(preview).toStrictEqual({
          domain: "gmail.com",
          claimable: false,
          reason: "public",
        });
      }),
      owner,
    ),
  );

  it.effect("returns the previous domain when the owner releases it", () =>
    run(
      Effect.gen(function* () {
        yield* call("ClaimWorkspaceDomain", { domain: "acme.test", autoJoin: true });

        const released = yield* call("ReleaseWorkspaceDomain", {});
        const stored = yield* readWorkspace();

        expect(released).toStrictEqual({ domain: "acme.test" });
        expect(stored.emailDomain).toBeNull();
        expect(stored.letUsersJoinByDomain).toBe(false);
      }),
      owner,
    ),
  );
});
