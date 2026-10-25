import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, JSONSchema, Layer, Ref, type Schema } from "effect";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { LinkProspectCircle, ListProspectCircles, UnlinkProspectCircle } from "./prospects";

interface Registration {
  readonly name: string;
  readonly payload: Schema.Schema<object>;
  readonly run: (
    payload: { readonly request: object },
    context: RetoolContext,
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService>;
}

const OPERATOR: RetoolContext = { userEmail: " Fabia@Reintersect.com " };
const HOME = "org-reintersect";
const OTHER = "org-acme";

const RpcTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: false }), RedisTestLayer);

const withHome = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.withConfigProvider(
    effect,
    ConfigProvider.fromMap(new Map([["REINTERSECT_HOME_ORGANIZATION_ID", HOME]])),
  );

const registrations = Effect.gen(function* () {
  const entries = yield* Ref.make<ReadonlyArray<Registration>>([]);
  const service = {
    register: (entry: Registration) => Ref.update(entries, (current) => [...current, entry]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    Layer.mergeAll(
      ListProspectCircles.layer,
      LinkProspectCircle.layer,
      UnlinkProspectCircle.layer,
    ).pipe(Layer.provide(Layer.succeed(RetoolRPCService, service))),
  );

  return yield* Ref.get(entries);
});

const call = (name: string, request: object, context: RetoolContext = OPERATOR) =>
  registrations.pipe(
    Effect.flatMap((tools) => Array.findFirst(tools, (tool) => tool.name === name)),
    Effect.flatMap((tool) => tool.run({ request }, context)),
    Effect.orDie,
  );

const failure = (code: string) => ({ success: false, error: { code } });

interface SeedCircleOptions {
  readonly slug: string;
  readonly orgId?: string;
  readonly external?: boolean;
  readonly createdAt?: Date;
}

const seedCircle = ({ slug, orgId = HOME, external = true, createdAt }: SeedCircleOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.create({
      data: { id: `team-${slug}`, name: slug, emoji: "🛹", slug, orgId, external, createdAt },
    }),
  );

const seedWorkspaces = Effect.flatMap(PrismaService, (db) =>
  db.organization.createMany({
    data: [
      { id: HOME, name: "Reintersect", slug: "reintersect" },
      { id: OTHER, name: "Acme", slug: "acme" },
    ],
  }),
);

const connect = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnection.create({
      data: {
        id: `connection-${teamId}`,
        status: "active",
        hostPeerId: `host-${teamId}`,
        peers: {
          create: [
            {
              id: `host-${teamId}`,
              kind: "reintersect",
              role: "host",
              status: "active",
              teamId,
              organizationId: HOME,
              displayName: "Reintersect",
            },
            {
              id: `peer-${teamId}`,
              kind: "reintersect",
              role: "peer",
              status: "active",
              organizationId: OTHER,
              displayName: "Freestyle",
            },
          ],
        },
      },
    }),
  );

describe("Prospect circle Retool RPCs", () => {
  it.scoped("exposes every tool with one required JSON request argument", () =>
    Effect.gen(function* () {
      const tools = yield* registrations;

      expect(tools.map(({ name }) => name).sort()).toEqual([
        "LinkProspectCircle",
        "ListProspectCircles",
        "UnlinkProspectCircle",
      ]);
      yield* Effect.forEach(tools, ({ payload }) =>
        Effect.gen(function* () {
          const args = yield* processSchema(
            JSONSchema.make(payload) as JSONSchema.JsonSchema7Object,
          );

          expect(args).toEqual({
            request: { type: "json", required: true, description: expect.any(String) },
          });
        }),
      );
    }),
  );

  it.scoped(
    "links an external circle to an email and a company domain, lists it and unlinks it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspaces;
        yield* seedCircle({ slug: "freestyle" });

        const linked = yield* call("LinkProspectCircle", {
          circle: "freestyle",
          email: " Ben@Freestyle.SH ",
          domain: "freestyle.sh",
        }).pipe(withHome);
        const listed = yield* call("ListProspectCircles", { search: "freestyle.sh" }).pipe(
          withHome,
        );
        const relinked = yield* call("LinkProspectCircle", {
          circle: "freestyle",
          domain: "@Freestyle.sh",
          backfill: "all",
        }).pipe(withHome);

        expect(linked).toMatchObject({
          success: true,
          data: {
            teamId: "team-freestyle",
            slug: "freestyle",
            link: {
              email: "ben@freestyle.sh",
              domain: "freestyle.sh",
              backfill: "days30",
              createdBy: "fabia@reintersect.com",
            },
            connectedTo: [],
          },
        });
        expect(listed).toMatchObject({
          success: true,
          data: { items: [{ slug: "freestyle" }], nextCursor: null },
        });
        expect(relinked).toMatchObject({
          success: true,
          data: { link: { email: null, domain: "freestyle.sh", backfill: "all" } },
        });

        const unlinked = yield* call("UnlinkProspectCircle", { circle: "freestyle" }).pipe(
          withHome,
        );

        expect(unlinked).toMatchObject({ success: true, data: { slug: "freestyle", link: null } });
        expect(yield* db.prospectCircle.count({})).toBe(0);
        expect(
          yield* call("UnlinkProspectCircle", { circle: "freestyle" }).pipe(withHome),
        ).toMatchObject(failure("not_found"));
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "lists open circles by default and connected ones with the workspace they joined",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaces;
        yield* seedCircle({ slug: "older", createdAt: new Date("2026-10-01T00:00:00Z") });
        yield* seedCircle({ slug: "newer", createdAt: new Date("2026-10-02T00:00:00Z") });
        yield* seedCircle({ slug: "joined", createdAt: new Date("2026-10-03T00:00:00Z") });
        yield* seedCircle({ slug: "internal", external: false });
        yield* seedCircle({ slug: "elsewhere", orgId: OTHER });
        yield* connect("team-joined");

        const open = yield* call("ListProspectCircles", { limit: 1 }).pipe(withHome);
        const next = yield* call("ListProspectCircles", {
          limit: 1,
          after: (open as { data: { nextCursor: string } }).data.nextCursor,
        }).pipe(withHome);
        const connected = yield* call("ListProspectCircles", { status: "connected" }).pipe(
          withHome,
        );

        expect(open).toMatchObject({ success: true, data: { items: [{ slug: "newer" }] } });
        expect(next).toMatchObject({
          success: true,
          data: { items: [{ slug: "older" }], nextCursor: null },
        });
        expect(connected).toMatchObject({
          success: true,
          data: { items: [{ slug: "joined", connectedTo: ["Freestyle"] }] },
        });
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "refuses links that could never match or would leak",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspaces;
        yield* seedCircle({ slug: "freestyle" });
        yield* seedCircle({ slug: "second" });
        yield* seedCircle({ slug: "internal", external: false });
        yield* seedCircle({ slug: "joined" });
        yield* seedCircle({ slug: "elsewhere", orgId: OTHER });
        yield* connect("team-joined");
        yield* call("LinkProspectCircle", { circle: "freestyle", email: "ben@freestyle.sh" }).pipe(
          withHome,
        );

        const link = (request: object) => call("LinkProspectCircle", request).pipe(withHome);

        expect(yield* link({ circle: "second" })).toMatchObject(failure("invalid_request"));
        expect(yield* link({ circle: "second", domain: "gmail.com" })).toMatchObject(
          failure("public_domain"),
        );
        expect(yield* link({ circle: "second", domain: "not a domain" })).toMatchObject(
          failure("invalid_domain"),
        );
        expect(yield* link({ circle: "second", email: "ben@freestyle.sh" })).toMatchObject(
          failure("email_taken"),
        );
        expect(yield* link({ circle: "internal", domain: "acme.com" })).toMatchObject(
          failure("not_external"),
        );
        expect(yield* link({ circle: "joined", domain: "acme.com" })).toMatchObject(
          failure("already_connected"),
        );
        expect(yield* link({ circle: "elsewhere", domain: "acme.com" })).toMatchObject(
          failure("not_found"),
        );
        expect(
          yield* call("LinkProspectCircle", { circle: "second", domain: "acme.com" }, {}).pipe(
            withHome,
          ),
        ).toMatchObject(failure("unauthenticated"));
        expect(
          yield* call("LinkProspectCircle", { circle: "second", domain: "acme.com" }),
        ).toMatchObject(failure("not_configured"));
        expect(yield* db.prospectCircle.count({})).toBe(1);
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});
