import type { Prisma } from "@reintersect/database";
import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { afterAll, describe, expect, it } from "@effect/vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  workspaceSpecificsCreate,
  workspaceSpecificsPatch,
  workspaceSpecificsUpsert,
} from "#services/workspaceIntegrations/specificsWrite";

const EXPIRES_AT = new Date("2026-08-24T12:00:00.000Z");

const GITHUB_SPECIFICS: WorkspaceSpecificsWithoutDBKeys<"Github"> = {
  installationId: "4595092",
  accessToken: "github-installation-token",
  expiresAt: EXPIRES_AT,
  suspendedAt: null,
  revokedAt: null,
};

const LINEAR_SPECIFICS: WorkspaceSpecificsWithoutDBKeys<"Linear"> = {
  accessToken: "linear-access",
  refreshToken: "linear-refresh",
  expiresAt: EXPIRES_AT,
  scope: "read write app:mentionable",
  tokenType: "Bearer",
  revokedAt: null,
};

const GRANOLA_SPECIFICS: WorkspaceSpecificsWithoutDBKeys<"Granola"> = {
  accessToken: "granola-workspace-key",
  webhookId: "whe_1",
  webhookSecret: "whsec_1",
  lastDeliveryAt: null,
  pollCursorAt: null,
  revokedAt: null,
};

describe("workspaceSpecificsUpsert", () => {
  it("rewrites an existing GitHub row rather than merely connecting it", () => {
    expect(workspaceSpecificsUpsert("Github", GITHUB_SPECIFICS)).toStrictEqual({
      githubProviderSpecifics: {
        upsert: { create: GITHUB_SPECIFICS, update: GITHUB_SPECIFICS },
      },
    });
  });

  it("wraps Linear tokens under its own relation key", () => {
    expect(workspaceSpecificsUpsert("Linear", LINEAR_SPECIFICS)).toStrictEqual({
      linearProviderSpecifics: {
        upsert: { create: LINEAR_SPECIFICS, update: LINEAR_SPECIFICS },
      },
    });
  });

  it("wraps the Granola key under its own relation key", () => {
    expect(workspaceSpecificsUpsert("Granola", GRANOLA_SPECIFICS)).toStrictEqual({
      granolaProviderSpecifics: {
        upsert: { create: GRANOLA_SPECIFICS, update: GRANOLA_SPECIFICS },
      },
    });
  });
});

describe("workspaceSpecificsCreate", () => {
  it("uses a nested create for a first installation", () => {
    expect(workspaceSpecificsCreate("Github", GITHUB_SPECIFICS)).toStrictEqual({
      githubProviderSpecifics: { create: GITHUB_SPECIFICS },
    });
  });
});

describe("workspaceSpecificsPatch", () => {
  it("updates only the given GitHub columns", () => {
    const suspendedAt = new Date("2026-08-24T13:00:00.000Z");

    expect(workspaceSpecificsPatch("Github", { suspendedAt })).toStrictEqual({
      githubProviderSpecifics: { update: { suspendedAt } },
    });
  });

  it("updates only the given Linear columns", () => {
    expect(workspaceSpecificsPatch("Linear", { revokedAt: EXPIRES_AT })).toStrictEqual({
      linearProviderSpecifics: { update: { revokedAt: EXPIRES_AT } },
    });
  });

  it("stamps a Granola delivery without touching the stored key", () => {
    expect(workspaceSpecificsPatch("Granola", { lastDeliveryAt: EXPIRES_AT })).toStrictEqual({
      granolaProviderSpecifics: { update: { lastDeliveryAt: EXPIRES_AT } },
    });
  });
});

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: "postgresql://nobody:nobody@127.0.0.1:1/none" }),
});

afterAll(() => db.$disconnect());

const rejectedByValidation = (data: Prisma.WorkspaceIntegrationUpdateInput) =>
  db.workspaceIntegration
    .update({
      where: { organizationId_provider: { organizationId: "org", provider: "Github" } },
      data,
    })
    .then(() => false)
    .catch((error: Error) => error.constructor.name === "PrismaClientValidationError");

describe("what Prisma accepts", () => {
  it("takes the GitHub upsert payload", async () => {
    expect(await rejectedByValidation(workspaceSpecificsUpsert("Github", GITHUB_SPECIFICS))).toBe(
      false,
    );
  });

  it("takes the Linear upsert payload", async () => {
    expect(await rejectedByValidation(workspaceSpecificsUpsert("Linear", LINEAR_SPECIFICS))).toBe(
      false,
    );
  });

  it("takes the Granola upsert payload", async () => {
    expect(await rejectedByValidation(workspaceSpecificsUpsert("Granola", GRANOLA_SPECIFICS))).toBe(
      false,
    );
  });

  it("takes a partial patch payload", async () => {
    expect(
      await rejectedByValidation(workspaceSpecificsPatch("Github", { revokedAt: EXPIRES_AT })),
    ).toBe(false);
  });

  it("refuses a nested update carrying the foreign key the read used to leak", async () => {
    expect(
      await rejectedByValidation({
        githubProviderSpecifics: {
          update: { ...GITHUB_SPECIFICS, id: "row-1", integrationId: "integration-1" },
        },
      } as never),
    ).toBe(true);
  });
});
