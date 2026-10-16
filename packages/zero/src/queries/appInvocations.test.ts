import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  queryJoins,
  runZQL,
  seedApp,
  seedAppInstall,
} from "#__test__/index";
import { appInvocationQueries, isLiveAppInvocation } from "#queries/appInvocations";

type InvocationFields = Partial<Prisma.AppInvocationUncheckedCreateInput>;

const seedInvocations = Effect.fn("test.seedInvocations")(function* (
  rows: ReadonlyArray<InvocationFields>,
) {
  const db = yield* PrismaService;

  const app = yield* seedApp();
  const installId = yield* seedAppInstall(app);

  return yield* Effect.forEach(rows, (row, index) =>
    db.appInvocation
      .create({
        data: {
          id: createId(),
          kind: "Command",
          name: "deploy",
          appId: app.appId,
          installId,
          organizationId: REINTERSECT_ORG_ID,
          invokerMemberId: BRUNO_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: new Date(Date.UTC(2026, 9, 13, 12, index)),
          ...row,
        },
        select: { id: true },
      })
      .pipe(Effect.map(({ id }) => id)),
  );
});

describe("appInvocations.open", () => {
  it.effect(
    "returns the caller's pending, failed, private and notice answers on the surface",
    () =>
      Effect.gen(function* () {
        const [running, deferred, failed, privateAnswer, noticed] = yield* seedInvocations([
          { status: "Running" },
          { status: "Deferred" },
          { status: "Failed", failureReason: "timeout" },
          { status: "Answered", visibility: "Private", expiresAt: new Date("2026-10-14") },
          {
            status: "Answered",
            visibility: "Public",
            notice: { tone: "success", text: "Deployed" },
            expiresAt: new Date("2026-10-14"),
          },
          { status: "Answered", visibility: "Public" },
          {
            status: "Answered",
            visibility: "Public",
            notice: { tone: "info", text: "Queued" },
            expiresAt: new Date("2026-10-14"),
            dismissedAt: new Date("2026-10-13"),
          },
          { status: "Failed", dismissedAt: new Date("2026-10-13") },
          { status: "Answered", visibility: "Private", dismissedAt: new Date("2026-10-13") },
          { status: "Running", invokerMemberId: AUSTIN_MEMBER_ID },
          { status: "Running", teamId: null, partnerMemberId: FABIA_MEMBER_ID },
        ]);

        const open = yield* runZQL(
          appInvocationQueries.open.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: BRUNO_CTX }),
        );

        expect(open.map(({ id }) => id)).toStrictEqual([
          running,
          deferred,
          failed,
          privateAnswer,
          noticed,
        ]);
        expect(open[4]?.notice).toStrictEqual({ tone: "success", text: "Deployed" });
        expect(open[0]?.app?.name).toBe("Deploy board");
        expect(open[0]?.blocks).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "scopes direct message invocations to the partner and the invoker",
    () =>
      Effect.gen(function* () {
        const [toFabia] = yield* seedInvocations([
          { status: "Running", teamId: null, partnerMemberId: FABIA_MEMBER_ID },
          { status: "Running", teamId: null, partnerMemberId: AUSTIN_MEMBER_ID },
          { status: "Running" },
        ]);

        const bruno = yield* runZQL(
          appInvocationQueries.open.fn({
            args: { partnerMemberId: FABIA_MEMBER_ID },
            ctx: BRUNO_CTX,
          }),
        );
        const austin = yield* runZQL(
          appInvocationQueries.open.fn({
            args: { partnerMemberId: FABIA_MEMBER_ID },
            ctx: AUSTIN_CTX,
          }),
        );

        expect(bruno.map(({ id }) => id)).toStrictEqual([toFabia]);
        expect(austin).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("appInvocations.publicPending", () => {
  it("pins every access gate to literal ids so each runs as a scalar", () => {
    const joinsOf = (args: { teamId: string } | { partnerMemberId: string }) =>
      queryJoins(appInvocationQueries.publicPending.fn({ args, ctx: FABIA_CTX })).map(
        ({ path, scalar }) => [path, scalar],
      );

    expect(joinsOf({ teamId: ALL_HANDS_TEAM_ID })).toEqual([
      ["appInvocation>team", true],
      ["appInvocation>team>teamMembers", true],
      ["appInvocation>team>teamMembers>member", true],
    ]);
    expect(joinsOf({ partnerMemberId: BRUNO_MEMBER_ID })).toEqual([
      ["appInvocation>partner", true],
      ["appInvocation>partner>user", true],
    ]);
  });

  it.effect(
    "shows other circle members a public deferral, and nothing private, running, settled or out of reach",
    () =>
      Effect.gen(function* () {
        const [brunos, , , , , austins] = yield* seedInvocations([
          { status: "Deferred", visibility: "Public" },
          { status: "Deferred", visibility: "Private" },
          { status: "Running" },
          { status: "Answered", visibility: "Public" },
          { status: "Failed" },
          { status: "Deferred", visibility: "Public", invokerMemberId: AUSTIN_MEMBER_ID },
          { status: "Deferred", visibility: "Public", teamId: BRUNO_TEAM_ID },
          {
            status: "Deferred",
            visibility: "Public",
            teamId: null,
            partnerMemberId: FABIA_MEMBER_ID,
          },
        ]);

        const pendingFor = (ctx: typeof BRUNO_CTX, teamId: string) =>
          runZQL(appInvocationQueries.publicPending.fn({ args: { teamId }, ctx }));

        const fabia = yield* pendingFor(FABIA_CTX, ALL_HANDS_TEAM_ID);
        const austin = yield* pendingFor(AUSTIN_CTX, ALL_HANDS_TEAM_ID);
        const bruno = yield* pendingFor(BRUNO_CTX, ALL_HANDS_TEAM_ID);
        const outsider = yield* pendingFor(AUSTIN_CTX, BRUNO_TEAM_ID);

        expect(fabia.map(({ id }) => id)).toStrictEqual([brunos, austins]);
        expect(austin.map(({ id }) => id)).toStrictEqual([brunos]);
        expect(bruno.map(({ id }) => id)).toStrictEqual([austins]);
        expect(outsider).toStrictEqual([]);
        expect(austin[0]).toMatchObject({
          visibility: "Public",
          privateContent: null,
          notice: null,
          app: { name: "Deploy board" },
          invoker: { id: BRUNO_MEMBER_ID, user: { id: BRUNO_USER_ID } },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a public deferral in a direct message only to the partner",
    () =>
      Effect.gen(function* () {
        const dm = { teamId: null, visibility: "Public" as const, status: "Deferred" as const };
        const [toFabia, , , toAustin, fromFabia] = yield* seedInvocations([
          { ...dm, partnerMemberId: FABIA_MEMBER_ID },
          { ...dm, partnerMemberId: FABIA_MEMBER_ID, visibility: "Private" },
          { ...dm, partnerMemberId: FABIA_MEMBER_ID, status: "Running", visibility: null },
          { ...dm, partnerMemberId: AUSTIN_MEMBER_ID },
          { ...dm, partnerMemberId: BRUNO_MEMBER_ID, invokerMemberId: FABIA_MEMBER_ID },
        ]);

        const pendingFor = (ctx: typeof BRUNO_CTX, partnerMemberId: string) =>
          runZQL(appInvocationQueries.publicPending.fn({ args: { partnerMemberId }, ctx }));

        const fabia = yield* pendingFor(FABIA_CTX, BRUNO_MEMBER_ID);
        const austin = yield* pendingFor(AUSTIN_CTX, BRUNO_MEMBER_ID);
        const bruno = yield* pendingFor(BRUNO_CTX, FABIA_MEMBER_ID);
        const bystander = yield* pendingFor(AUSTIN_CTX, FABIA_MEMBER_ID);

        expect(fabia.map(({ id }) => id)).toStrictEqual([toFabia]);
        expect(austin.map(({ id }) => id)).toStrictEqual([toAustin]);
        expect(bruno.map(({ id }) => id)).toStrictEqual([fromFabia]);
        expect(bystander).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("isLiveAppInvocation", () => {
  it("hides private and notice answers once they expire", () => {
    expect(isLiveAppInvocation({ expiresAt: null }, 1000)).toBe(true);
    expect(isLiveAppInvocation({ expiresAt: 2000 }, 1000)).toBe(true);
    expect(isLiveAppInvocation({ expiresAt: 1000 }, 1000)).toBe(false);
  });
});
