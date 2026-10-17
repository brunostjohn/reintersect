import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, JSONSchema, Layer, Ref, Schema, TestClock } from "effect";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { WaitlistStreamSchedulerLive } from "#services/waitlistStreamScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { letSomeoneIn, revokeAccess, sendYoureInEmail } from "#waitlist/access";
import { PageCursor } from "#waitlist/cursor";
import { waitlistRpcResult } from "#waitlist/rpcResult";
import {
  ApproveDomain,
  CreateInviteCode,
  LetSomeoneIn,
  ListApprovedDomains,
  ListInviteCodes,
  ListWaitlist,
  RemoveApprovedDomain,
  RevokeAccess,
  RevokeInviteCode,
  SendYoureInEmail,
  UpdateInviteCode,
} from "./waitlist";

interface Registration {
  readonly name: string;
  readonly payload: Schema.Schema<object>;
  readonly run: (
    payload: { readonly request: object },
    context: RetoolContext,
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService>;
}

const OPERATOR: RetoolContext = { userEmail: " Bruno@Reintersect.com " };
const CALLER = "bruno@reintersect.com";
const NOW = Date.parse("2026-10-07T12:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(NOW + offset);

const RpcTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: false }), RedisTestLayer);
const SchedulingTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: false }),
  WaitlistStreamSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const registrations = Effect.gen(function* () {
  const entries = yield* Ref.make<ReadonlyArray<Registration>>([]);
  const service = {
    register: (entry: Registration) => Ref.update(entries, (current) => [...current, entry]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    Layer.mergeAll(
      ListWaitlist.layer,
      LetSomeoneIn.layer,
      SendYoureInEmail.layer,
      RevokeAccess.layer,
      ListInviteCodes.layer,
      CreateInviteCode.layer,
      UpdateInviteCode.layer,
      RevokeInviteCode.layer,
      ListApprovedDomains.layer,
      ApproveDomain.layer,
      RemoveApprovedDomain.layer,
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

const dataOf =
  <A, I>(schema: Schema.Schema<A, I>) =>
  (response: unknown) =>
    Schema.decodeUnknownSync(Schema.Struct({ success: Schema.Literal(true), data: schema }))(
      response,
    ).data;

const failure = (code: string) => ({ success: false, error: { code } });

const Page = <A, I>(item: Schema.Schema<A, I>) =>
  Schema.Struct({ items: Schema.Array(item), nextCursor: Schema.NullOr(Schema.String) });

const EmailPage = Page(Schema.Struct({ email: Schema.String }));

const CodePage = Page(Schema.Struct({ code: Schema.String }));

const Identified = Schema.Struct({ id: Schema.String });

const emailsOf = (page: typeof EmailPage.Type) => Array.map(page.items, ({ email }) => email);

const codesOf = (page: typeof CodePage.Type) => Array.map(page.items, ({ code }) => code);

describe("Waitlist Retool registration", () => {
  it.scoped("exposes every tool with one required JSON request argument", () =>
    Effect.gen(function* () {
      const tools = yield* registrations;

      expect(tools.map(({ name }) => name).sort()).toEqual([
        "ApproveDomain",
        "CreateInviteCode",
        "LetSomeoneIn",
        "ListApprovedDomains",
        "ListInviteCodes",
        "ListWaitlist",
        "RemoveApprovedDomain",
        "RevokeAccess",
        "RevokeInviteCode",
        "SendYoureInEmail",
        "UpdateInviteCode",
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
    "requires a caller for every change and rejects malformed requests",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* Effect.forEach(
          [
            "LetSomeoneIn",
            "SendYoureInEmail",
            "RevokeAccess",
            "CreateInviteCode",
            "UpdateInviteCode",
            "RevokeInviteCode",
            "ApproveDomain",
            "RemoveApprovedDomain",
          ],
          (name) =>
            Effect.gen(function* () {
              expect(yield* call(name, {}, {})).toMatchObject(failure("unauthenticated"));
              expect(yield* call(name, {}, { userEmail: "   " })).toMatchObject(
                failure("unauthenticated"),
              );
            }),
        );
        expect(yield* db.inviteCode.count({})).toBe(0);

        const invalidEmail = yield* call("LetSomeoneIn", { email: "not-an-email" });
        const forged = yield* call("RevokeAccess", { email: "ana@acme.com", approvedBy: "x" });
        const badLimit = yield* call("ListWaitlist", { limit: 0 });
        const badStatus = yield* call("ListWaitlist", { status: "rejected" });
        const badCursor = yield* call("ListWaitlist", { after: "not a cursor" });
        const foreignCursorValue = yield* Schema.encode(PageCursor)({ at: null, id: "someone" });
        const foreignCursor = yield* call("ListWaitlist", { after: foreignCursorValue });

        expect(invalidEmail).toMatchObject(failure("invalid_request"));
        expect(invalidEmail).toMatchObject({
          error: { message: expect.stringContaining("email") },
        });
        expect(forged).toMatchObject({
          error: { code: "invalid_request", message: expect.stringContaining("approvedBy") },
        });
        expect(badLimit).toMatchObject(failure("invalid_request"));
        expect(badStatus).toMatchObject(failure("invalid_request"));
        expect(badCursor).toMatchObject(failure("invalid_request"));
        expect(foreignCursor).toMatchObject(failure("invalid_request"));
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});

describe("ListWaitlist", () => {
  it.scoped(
    "pages waiting people oldest first and shows accounts, workspaces and codes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.user.create({
          data: { id: "user-ana", name: "Ana Ruiz", email: "ana@acme.com", emailVerified: true },
        });
        yield* db.organization.create({ data: { id: "org-acme", name: "Acme", slug: "acme" } });
        yield* db.organization.create({ data: { id: "org-beta", name: "Beta", slug: "beta" } });
        yield* db.member.createMany({
          data: [
            {
              organizationId: "org-acme",
              userId: "user-ana",
              role: "owner",
              createdAt: at(-3 * DAY),
            },
            {
              organizationId: "org-beta",
              userId: "user-ana",
              role: "member",
              createdAt: at(-2 * DAY),
            },
          ],
        });
        const code = yield* db.inviteCode.create({ data: { code: "K7QF2MXP", createdBy: CALLER } });
        yield* db.waitlist.createMany({
          data: [
            {
              email: "ana@acme.com",
              name: "Ana Ruiz",
              userId: "user-ana",
              source: "app",
              createdAt: at(-3 * DAY),
            },
            { email: "bo@beta.io", createdAt: at(-2 * DAY) },
            { email: "cleo@gamma.dev", name: "Cleo", createdAt: at(-1 * DAY) },
            {
              email: "dev@delta.dev",
              createdAt: at(-4 * DAY),
              accepted: true,
              acceptedAt: at(-1 * HOUR),
              approvedVia: "invite_code",
              inviteCodeId: code.id,
            },
            {
              email: "eve@eps.dev",
              createdAt: at(-5 * DAY),
              accepted: true,
              acceptedAt: at(-2 * HOUR),
              approvedVia: "legacy",
            },
          ],
        });

        const first = yield* call("ListWaitlist", { limit: 2 });
        const firstPage = dataOf(EmailPage)(first);
        const second = dataOf(EmailPage)(
          yield* call("ListWaitlist", { limit: 2, after: firstPage.nextCursor }),
        );
        const approved = yield* call("ListWaitlist", { status: "approved" });
        const all = dataOf(EmailPage)(yield* call("ListWaitlist", { status: "all", limit: 3 }));
        const allRest = dataOf(EmailPage)(
          yield* call("ListWaitlist", { status: "all", limit: 3, after: all.nextCursor }),
        );

        expect(emailsOf(firstPage)).toEqual(["ana@acme.com", "bo@beta.io"]);
        expect(first).toMatchObject({
          data: {
            items: [
              {
                email: "ana@acme.com",
                name: "Ana Ruiz",
                source: "app",
                hasAccount: true,
                accepted: false,
                code: null,
                workspaces: [
                  { id: "org-acme", name: "Acme", slug: "acme", role: "owner" },
                  { id: "org-beta", name: "Beta", slug: "beta", role: "member" },
                ],
              },
              { email: "bo@beta.io", hasAccount: false, source: "landing", workspaces: [] },
            ],
          },
        });
        expect(emailsOf(second)).toEqual(["cleo@gamma.dev"]);
        expect(second.nextCursor).toBeNull();
        expect(emailsOf(dataOf(EmailPage)(approved))).toEqual(["dev@delta.dev", "eve@eps.dev"]);
        expect(approved).toMatchObject({
          data: {
            items: [
              { code: "K7QF2MXP", approvedVia: "invite_code", acceptedAt: at(-1 * HOUR) },
              { code: null, approvedVia: "legacy" },
            ],
          },
        });
        expect([...emailsOf(all), ...emailsOf(allRest)]).toEqual([
          "cleo@gamma.dev",
          "bo@beta.io",
          "ana@acme.com",
          "dev@delta.dev",
          "eve@eps.dev",
        ]);
        expect(allRest.nextCursor).toBeNull();
        expect(
          emailsOf(dataOf(EmailPage)(yield* call("ListWaitlist", { search: "  RUIZ " }))),
        ).toEqual(["ana@acme.com"]);
        expect(
          emailsOf(
            dataOf(EmailPage)(yield* call("ListWaitlist", { status: "all", search: "BETA" })),
          ),
        ).toEqual(["bo@beta.io"]);
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});

describe("LetSomeoneIn", () => {
  it.scoped(
    "approves a new email, schedules the stream event and email, and repeats safely",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* TestClock.setTime(NOW);
        const entry = yield* letSomeoneIn({
          email: "ana@acme.com",
          name: "Ana Ruiz",
          sendEmail: true,
          caller: CALLER,
        });

        expect(entry).toMatchObject({
          email: "ana@acme.com",
          name: "Ana Ruiz",
          source: "retool",
          hasAccount: false,
          accepted: true,
          acceptedAt: new Date(NOW),
          approvedVia: "retool",
          approvedBy: CALLER,
        });
        expect(yield* scheduled.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "post-waitlist-stream-event",
            payload: {
              waitlistId: entry.id,
              event: { _tag: "approved", via: "retool", approvedBy: CALLER },
            },
            idempotencyKey: `waitlist:${entry.id}:approved:${NOW}`,
          }),
          expect.objectContaining({
            jobId: "send-youre-in-email",
            payload: { email: "ana@acme.com", senderEmail: CALLER },
          }),
        ]);

        yield* TestClock.adjust("1 minute");
        const repeat = yield* letSomeoneIn({
          email: "ana@acme.com",
          name: "Someone Else",
          sendEmail: false,
          caller: "other@reintersect.com",
        });
        const afterRepeat = yield* scheduled.getScheduledJobs;

        expect(repeat).toMatchObject({
          name: "Ana Ruiz",
          acceptedAt: new Date(NOW),
          approvedBy: CALLER,
        });
        expect(afterRepeat).toHaveLength(3);
        expect(afterRepeat[2]).toMatchObject({
          jobId: "post-waitlist-stream-event",
          idempotencyKey: `waitlist:${entry.id}:approved:${NOW}`,
        });

        yield* revokeAccess({ email: "ana@acme.com" });
        yield* letSomeoneIn({ email: "ana@acme.com", sendEmail: false, caller: CALLER });

        expect((yield* scheduled.getScheduledJobs)[3]).toMatchObject({
          idempotencyKey: `waitlist:${entry.id}:approved:${NOW + 60_000}`,
        });
      }).pipe(Effect.provide(SchedulingTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "keeps a waiting row's place, fills its name, and links an existing account",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.waitlist.create({
          data: { email: "cleo@gamma.dev", source: "app", createdAt: at(-9 * DAY) },
        });
        yield* db.user.create({
          data: { id: "user-dev", name: "Dev", email: "Dev@Delta.dev", emailVerified: true },
        });
        yield* db.organization.create({ data: { id: "org-delta", name: "Delta", slug: "delta" } });
        yield* db.member.create({
          data: { organizationId: "org-delta", userId: "user-dev", role: "admin,owner" },
        });

        const cleo = yield* letSomeoneIn({
          email: "cleo@gamma.dev",
          name: "Cleo",
          sendEmail: false,
          caller: CALLER,
        });
        const dev = yield* letSomeoneIn({
          email: "dev@delta.dev",
          sendEmail: false,
          caller: CALLER,
        });

        expect(cleo).toMatchObject({
          name: "Cleo",
          source: "app",
          createdAt: at(-9 * DAY),
          accepted: true,
          approvedVia: "retool",
        });
        expect(dev).toMatchObject({
          hasAccount: true,
          workspaces: [{ id: "org-delta", name: "Delta", slug: "delta", role: "admin,owner" }],
        });
      }).pipe(Effect.provide(SchedulingTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "leaves a row approved another way untouched but still sends the email",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        yield* db.waitlist.create({
          data: {
            email: "eve@eps.dev",
            accepted: true,
            acceptedAt: at(-1 * DAY),
            approvedVia: "invite_code",
          },
        });

        const entry = yield* letSomeoneIn({
          email: "eve@eps.dev",
          sendEmail: true,
          caller: CALLER,
        });

        expect(entry).toMatchObject({
          approvedVia: "invite_code",
          approvedBy: null,
          acceptedAt: at(-1 * DAY),
        });
        expect(yield* scheduled.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "send-youre-in-email",
            payload: { email: "eve@eps.dev", senderEmail: CALLER },
          }),
        ]);
      }).pipe(Effect.provide(SchedulingTestLayer)),
    { timeout: 120_000 },
  );
});

describe("SendYoureInEmail and RevokeAccess", () => {
  it.scoped(
    "queues the email only for approved people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        yield* db.waitlist.createMany({
          data: [
            { email: "waiting@acme.com" },
            {
              email: "in@acme.com",
              accepted: true,
              acceptedAt: at(-1 * DAY),
              approvedVia: "retool",
            },
          ],
        });

        expect(
          yield* sendYoureInEmail({ email: "waiting@acme.com", caller: CALLER }).pipe(
            waitlistRpcResult,
          ),
        ).toMatchObject(failure("not_approved"));
        expect(
          yield* sendYoureInEmail({ email: "nobody@acme.com", caller: CALLER }).pipe(
            waitlistRpcResult,
          ),
        ).toMatchObject(failure("not_approved"));
        expect(
          yield* sendYoureInEmail({ email: "in@acme.com", caller: CALLER }).pipe(waitlistRpcResult),
        ).toEqual({ success: true, data: { queued: true } });
        expect(yield* scheduled.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "send-youre-in-email",
            payload: { email: "in@acme.com", senderEmail: CALLER },
          }),
        ]);
      }).pipe(Effect.provide(SchedulingTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "revokes access and clears the approval",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const code = yield* db.inviteCode.create({ data: { code: "K7QF2MXP", useCount: 1 } });
        yield* db.waitlist.create({
          data: {
            email: "ana@acme.com",
            accepted: true,
            acceptedAt: at(-1 * DAY),
            approvedVia: "invite_code",
            inviteCodeId: code.id,
          },
        });

        expect(yield* call("RevokeAccess", { email: " ANA@acme.com" })).toMatchObject({
          success: true,
          data: {
            email: "ana@acme.com",
            accepted: false,
            acceptedAt: null,
            approvedVia: null,
            approvedBy: null,
            code: null,
          },
        });
        expect(yield* call("RevokeAccess", { email: "nobody@acme.com" })).toMatchObject(
          failure("not_found"),
        );
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});

describe("Invite codes", () => {
  it.scoped(
    "creates one-time codes by default and normalized custom codes",
    () =>
      Effect.gen(function* () {
        const generated = yield* call("CreateInviteCode", {});
        const custom = yield* call("CreateInviteCode", {
          code: "launch-week",
          maxUses: null,
          expiresAt: "2026-12-01T00:00:00.000Z",
          note: "Hacker News",
        });

        expect(generated).toMatchObject({
          success: true,
          data: {
            code: expect.stringMatching(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/u),
            kind: "admin",
            workspace: null,
            maxUses: 1,
            useCount: 0,
            expiresAt: null,
            revokedAt: null,
            createdBy: CALLER,
            usedBy: [],
          },
        });
        expect(custom).toMatchObject({
          success: true,
          data: {
            code: "LAUNCHWEEK",
            link: expect.stringMatching(/\/auth\?code=LAUNCHWEEK$/u),
            maxUses: null,
            expiresAt: new Date("2026-12-01T00:00:00.000Z"),
            note: "Hacker News",
          },
        });
        expect(yield* call("CreateInviteCode", { code: "Launch Week" })).toMatchObject(
          failure("code_taken"),
        );
        expect(yield* call("CreateInviteCode", { code: "a-b" })).toMatchObject(
          failure("invalid_code"),
        );
        expect(yield* call("CreateInviteCode", { expiresAt: "next tuesday" })).toMatchObject(
          failure("invalid_request"),
        );
        expect(yield* call("CreateInviteCode", { maxUses: 0 })).toMatchObject(
          failure("invalid_request"),
        );
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "updates and revokes admin and referral codes without notes on referral codes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.organization.create({ data: { id: "org-acme", name: "Acme", slug: "acme" } });
        yield* db.inviteCode.createMany({
          data: [
            { id: "code-referral", code: "REFER234", organizationId: "org-acme", maxUses: 3 },
            { id: "code-admin", code: "ADMIN234", createdBy: CALLER },
          ],
        });

        const raised = yield* call("UpdateInviteCode", { id: "code-referral", maxUses: 10 });
        const noted = yield* call("UpdateInviteCode", { id: "code-referral", note: "VIP" });
        const cleared = yield* call("UpdateInviteCode", { id: "code-referral", note: null });
        const admin = yield* call("UpdateInviteCode", {
          id: "code-admin",
          note: "Conference",
          expiresAt: "2026-11-01T00:00:00.000Z",
        });
        const revoked = yield* call("RevokeInviteCode", { id: "code-admin" });

        yield* TestClock.adjust("1 hour");
        const revokedAgain = yield* call("RevokeInviteCode", { id: "code-admin" });

        expect(raised).toMatchObject({
          success: true,
          data: {
            code: "REFER234",
            kind: "referral",
            workspace: { id: "org-acme", name: "Acme", slug: "acme" },
            maxUses: 10,
            note: null,
            createdBy: null,
          },
        });
        expect(noted).toMatchObject(failure("referral_note_not_allowed"));
        expect(cleared).toMatchObject({ success: true, data: { note: null, maxUses: 10 } });
        expect(
          (yield* db.inviteCode.findUniqueOrThrow({ where: { id: "code-referral" } })).createdBy,
        ).toBeNull();
        expect(admin).toMatchObject({
          success: true,
          data: { note: "Conference", expiresAt: new Date("2026-11-01T00:00:00.000Z") },
        });
        expect(revoked).toMatchObject({ success: true, data: { revokedAt: new Date(NOW) } });
        expect(revokedAgain).toMatchObject({ success: true, data: { revokedAt: new Date(NOW) } });
        expect(yield* call("UpdateInviteCode", { id: "missing", maxUses: 2 })).toMatchObject(
          failure("not_found"),
        );
        expect(yield* call("RevokeInviteCode", { id: "missing" })).toMatchObject(
          failure("not_found"),
        );
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "lists active admin codes by default with who used them, newest first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.organization.create({ data: { id: "org-acme", name: "Acme", slug: "acme" } });
        yield* db.inviteCode.createMany({
          data: [
            { id: "code-open", code: "OPEN2345", createdAt: at(-1 * DAY), maxUses: null },
            {
              id: "code-launch",
              code: "LAUNCH23",
              createdAt: at(-2 * DAY),
              maxUses: 2,
              useCount: 1,
              note: "Launch week",
            },
            { id: "code-used", code: "USED2345", createdAt: at(-3 * DAY), maxUses: 1, useCount: 1 },
            {
              id: "code-expired",
              code: "EXPIRED2",
              createdAt: at(-4 * DAY),
              expiresAt: at(-1 * HOUR),
            },
            {
              id: "code-revoked",
              code: "REVOKED2",
              createdAt: at(-5 * DAY),
              revokedAt: at(-1 * DAY),
            },
            {
              id: "code-referral",
              code: "REFER234",
              createdAt: at(-6 * DAY),
              organizationId: "org-acme",
              maxUses: 3,
            },
          ],
        });
        yield* db.waitlist.createMany({
          data: [
            {
              email: "first@acme.com",
              accepted: true,
              acceptedAt: at(-2 * HOUR),
              approvedVia: "invite_code",
              inviteCodeId: "code-launch",
            },
            {
              email: "second@beta.io",
              name: "Second",
              accepted: true,
              acceptedAt: at(-1 * HOUR),
              approvedVia: "invite_code",
              inviteCodeId: "code-launch",
            },
          ],
        });

        const active = yield* call("ListInviteCodes", {});
        const inactive = dataOf(CodePage)(
          yield* call("ListInviteCodes", { includeInactive: true }),
        );
        const referral = yield* call("ListInviteCodes", { kind: "referral" });
        const firstPage = dataOf(CodePage)(
          yield* call("ListInviteCodes", { kind: "all", includeInactive: true, limit: 4 }),
        );
        const secondPage = dataOf(CodePage)(
          yield* call("ListInviteCodes", {
            kind: "all",
            includeInactive: true,
            limit: 4,
            after: firstPage.nextCursor,
          }),
        );

        expect(codesOf(dataOf(CodePage)(active))).toEqual(["OPEN2345", "LAUNCH23"]);
        expect(active).toMatchObject({
          data: {
            items: [
              { code: "OPEN2345", usedBy: [] },
              {
                code: "LAUNCH23",
                useCount: 1,
                usedBy: [
                  { email: "second@beta.io", name: "Second", at: at(-1 * HOUR) },
                  { email: "first@acme.com", name: null, at: at(-2 * HOUR) },
                ],
              },
            ],
          },
        });
        expect(codesOf(inactive)).toEqual([
          "OPEN2345",
          "LAUNCH23",
          "USED2345",
          "EXPIRED2",
          "REVOKED2",
        ]);
        expect(referral).toMatchObject({
          data: {
            items: [
              {
                code: "REFER234",
                kind: "referral",
                workspace: { id: "org-acme", name: "Acme", slug: "acme" },
              },
            ],
            nextCursor: null,
          },
        });
        expect([...codesOf(firstPage), ...codesOf(secondPage)]).toEqual([
          "OPEN2345",
          "LAUNCH23",
          "USED2345",
          "EXPIRED2",
          "REVOKED2",
          "REFER234",
        ]);
        expect(secondPage.nextCursor).toBeNull();
        expect(
          codesOf(dataOf(CodePage)(yield* call("ListInviteCodes", { search: "launch" }))),
        ).toEqual(["LAUNCH23"]);
        expect(
          codesOf(
            dataOf(CodePage)(yield* call("ListInviteCodes", { kind: "all", search: "acme" })),
          ),
        ).toEqual(["REFER234"]);
        expect(
          codesOf(dataOf(CodePage)(yield* call("ListInviteCodes", { search: "100%_" }))),
        ).toEqual([]);
        expect(yield* call("ListInviteCodes", { after: "garbage" })).toMatchObject(
          failure("invalid_request"),
        );
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});

describe("Approved domains", () => {
  it.scoped(
    "approves normalized company domains and counts who is waiting",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.waitlist.createMany({
          data: [
            { email: "ana@acme.com" },
            { email: "bo@acme.com", accepted: true, acceptedAt: at(-1 * DAY) },
            { email: "cy@eng.acme.com" },
            { email: "dee@notacme.com" },
          ],
        });

        const acme = yield* call("ApproveDomain", { domain: " @Acme.com ", note: "Partner" });
        const beta = dataOf(Identified)(yield* call("ApproveDomain", { domain: "ana@beta.io" }));

        expect(acme).toMatchObject({
          success: true,
          data: { domain: "acme.com", note: "Partner", createdBy: CALLER, waitingCount: 1 },
        });
        expect(yield* call("ApproveDomain", { domain: "gmail.com" })).toMatchObject(
          failure("public_domain"),
        );
        expect(yield* call("ApproveDomain", { domain: "Ana@GMAIL.com" })).toMatchObject(
          failure("public_domain"),
        );
        expect(yield* call("ApproveDomain", { domain: "localhost" })).toMatchObject(
          failure("invalid_domain"),
        );
        expect(yield* call("ApproveDomain", { domain: "ACME.com" })).toMatchObject(
          failure("already_approved"),
        );
        expect(yield* call("ListApprovedDomains", {})).toMatchObject({
          success: true,
          data: [
            { domain: "acme.com", waitingCount: 1 },
            { domain: "beta.io", waitingCount: 0, note: null },
          ],
        });
        expect(yield* call("ListApprovedDomains", { domain: "acme.com" })).toMatchObject(
          failure("invalid_request"),
        );
        expect(yield* call("RemoveApprovedDomain", { id: beta.id })).toEqual({
          success: true,
          data: { removed: true },
        });
        expect(yield* call("RemoveApprovedDomain", { id: beta.id })).toMatchObject(
          failure("not_found"),
        );
      }).pipe(Effect.provide(RpcTestLayer)),
    { timeout: 120_000 },
  );
});
