import { readFileSync } from "node:fs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { PgliteTestService } from "@reintersect/zero/test";
import { Effect } from "effect";
import { createServerTestLayer } from "#__test__/index";

const TestLayer = createServerTestLayer({ seed: true });

const MIGRATION_SQL = readFileSync(
  new URL(
    "../../../../packages/database/prisma/migrations/20261110120000_workspace_access_invite_codes/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

const DATA_STEPS_MARKER = "\n-- Backfill\n";

const REFERRAL_CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/u;

const EARLY = new Date("2026-01-01T00:00:00.000Z");

const FIXTURE_EMAILS = [
  "owner@acme.com",
  "second@acme.com",
  "joiner@acme.com",
  "solo@gmail.com",
  "landing@gmail.com",
  "accepted-landing@gmail.com",
];

const runDataSteps = Effect.gen(function* () {
  const { pglite } = yield* PgliteTestService;

  const start = MIGRATION_SQL.indexOf(DATA_STEPS_MARKER);

  expect(start).toBeGreaterThan(0);

  yield* Effect.promise(() => pglite.exec(MIGRATION_SQL.slice(start)));
});

const seedFixtures = Effect.gen(function* () {
  const db = yield* PrismaService;

  const user = (email: string, name: string) =>
    db.user.create({ data: { id: createId(), email, name, emailVerified: true } });

  const owner = yield* user("Owner@Acme.com", "Olu Owner");
  const secondOwner = yield* user("second@acme.com", "Sam Second");
  const joiner = yield* user("joiner@acme.com", "Jo Joiner");
  const solo = yield* user("solo@gmail.com", "Sol Solo");
  const organization = yield* db.organization.create({
    data: {
      id: createId(),
      name: "Acme",
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: secondOwner.id, role: "admin,owner" },
          { userId: joiner.id, role: "member" },
        ],
      },
    },
  });

  yield* db.waitlist.createMany({
    data: [
      { email: "owner@acme.com", createdAt: EARLY },
      { email: "joiner@acme.com", accepted: true, acceptedAt: EARLY },
      { email: "solo@gmail.com", accepted: true, acceptedAt: EARLY },
      { email: "landing@gmail.com", createdAt: EARLY },
      { email: "accepted-landing@gmail.com", accepted: true, acceptedAt: EARLY },
    ],
  });

  return { owner, secondOwner, joiner, solo, organizationId: organization.id };
});

const snapshot = Effect.gen(function* () {
  const db = yield* PrismaService;

  const waitlist = yield* db.waitlist.findMany({
    where: { email: { in: FIXTURE_EMAILS } },
    orderBy: { email: "asc" },
    select: {
      id: true,
      email: true,
      userId: true,
      name: true,
      source: true,
      createdAt: true,
      accepted: true,
      acceptedAt: true,
      approvedVia: true,
    },
  });
  const organizations = yield* db.organization.findMany({
    select: { id: true, referralCode: { select: { code: true, maxUses: true, useCount: true } } },
  });

  return { waitlist, organizations };
});

describe("workspace access migration data steps", () => {
  it.effect(
    "grandfathers owners, unwinds auto-accepted joiners and gives every workspace a code",
    () =>
      Effect.gen(function* () {
        const { owner, secondOwner, joiner, solo, organizationId } = yield* seedFixtures;

        yield* runDataSteps;

        const { waitlist, organizations } = yield* snapshot;
        const rows = new Map(waitlist.map((entry) => [entry.email, entry]));

        expect(rows.get("owner@acme.com")).toMatchObject({
          userId: owner.id,
          name: "Olu Owner",
          source: "landing",
          createdAt: EARLY,
          accepted: true,
          approvedVia: "grandfathered",
        });
        expect(rows.get("second@acme.com")).toMatchObject({
          userId: secondOwner.id,
          name: "Sam Second",
          source: "app",
          accepted: true,
          approvedVia: "grandfathered",
        });
        expect(rows.get("joiner@acme.com")).toMatchObject({
          userId: joiner.id,
          accepted: false,
          acceptedAt: null,
          approvedVia: null,
        });
        expect(rows.get("solo@gmail.com")).toMatchObject({
          userId: solo.id,
          accepted: true,
          acceptedAt: EARLY,
          approvedVia: "legacy",
        });
        expect(rows.get("accepted-landing@gmail.com")).toMatchObject({
          userId: null,
          accepted: true,
          approvedVia: "legacy",
        });
        expect(rows.get("landing@gmail.com")).toMatchObject({
          userId: null,
          accepted: false,
          acceptedAt: null,
          approvedVia: null,
        });
        expect(organizations.length).toBeGreaterThan(1);

        for (const organization of organizations) {
          expect(organization.referralCode).toMatchObject({ maxUses: 3, useCount: 0 });
          expect(organization.referralCode?.code).toMatch(REFERRAL_CODE);
        }

        expect(organizations.map(({ id }) => id)).toContain(organizationId);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("changes nothing when it runs a second time", () =>
    Effect.gen(function* () {
      yield* seedFixtures;
      yield* runDataSteps;

      const first = yield* snapshot;

      yield* runDataSteps;

      expect(yield* snapshot).toStrictEqual(first);
    }).pipe(Effect.provide(TestLayer)),
  );
});
