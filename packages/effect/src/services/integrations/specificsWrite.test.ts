import type { Prisma } from "@reintersect/database";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { afterAll, describe, expect, it } from "@effect/vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { specificsCreate, specificsUpsert } from "#services/integrations/specificsWrite";

const EXPIRES_AT = new Date("2026-08-13T12:00:00.000Z");

const GITHUB_SPECIFICS: IntegrationSpecificsWithoutDBKeys<"Github"> = {
  accessToken: "github-access",
  refreshToken: "github-refresh",
  expiresAt: EXPIRES_AT,
  refreshTokenExpiresAt: EXPIRES_AT,
  accountId: "github-account",
  login: "octocat",
  tokenType: "bearer",
  revokedAt: null,
};

const LINEAR_SPECIFICS: IntegrationSpecificsWithoutDBKeys<"Linear"> = {
  accessToken: "linear-access",
  refreshToken: "linear-refresh",
  expiresAt: EXPIRES_AT,
  accountId: "linear-account",
  email: "someone@example.com",
  scope: "read write",
  tokenType: "Bearer",
  revokedAt: null,
};

describe("specificsUpsert", () => {
  it("rewrites an existing GitHub row rather than merely connecting it", () => {
    expect(specificsUpsert("Github", GITHUB_SPECIFICS)).toStrictEqual({
      githubProviderSpecifics: {
        upsert: { create: GITHUB_SPECIFICS, update: GITHUB_SPECIFICS },
      },
    });
  });

  it("wraps Linear tokens under its own relation key", () => {
    expect(specificsUpsert("Linear", LINEAR_SPECIFICS)).toStrictEqual({
      linearProviderSpecifics: {
        upsert: { create: LINEAR_SPECIFICS, update: LINEAR_SPECIFICS },
      },
    });
  });
});

describe("specificsCreate", () => {
  it("uses a nested create for a first connection", () => {
    expect(specificsCreate("Github", GITHUB_SPECIFICS)).toStrictEqual({
      githubProviderSpecifics: { create: GITHUB_SPECIFICS },
    });
  });
});

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: "postgresql://nobody:nobody@127.0.0.1:1/none" }),
});

afterAll(() => db.$disconnect());

const rejectedByValidation = (data: Prisma.IntegrationConnectionUpdateInput) =>
  db.integrationConnection
    .update({ where: { memberId_provider: { memberId: "m", provider: "Github" } }, data })
    .then(() => false)
    .catch((error: Error) => error.constructor.name === "PrismaClientValidationError");

describe("what Prisma accepts", () => {
  it("takes the GitHub upsert payload", async () => {
    expect(await rejectedByValidation(specificsUpsert("Github", GITHUB_SPECIFICS))).toBe(false);
  });

  it("takes the Linear upsert payload", async () => {
    expect(await rejectedByValidation(specificsUpsert("Linear", LINEAR_SPECIFICS))).toBe(false);
  });

  it("refuses a nested update carrying the foreign key the read used to leak", async () => {
    expect(
      await rejectedByValidation({
        githubProviderSpecifics: {
          update: { ...GITHUB_SPECIFICS, id: "row-1", connectionId: "connection-1" },
        },
      } as never),
    ).toBe(true);
  });
});
