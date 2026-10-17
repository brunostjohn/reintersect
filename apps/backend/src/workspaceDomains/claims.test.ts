import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import {
  claimDomain,
  findAutoJoinWorkspaceForEmail,
  previewDomainClaim,
  releaseDomain,
  setDomainAutoJoin,
} from "#workspaceDomains/claims";

const run = <A, E>(effect: Effect.Effect<A, E, PrismaService>) =>
  effect.pipe(
    Effect.provide(
      PrismaService.Default.pipe(
        Layer.provide(
          createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(false))),
        ),
      ),
    ),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.match(exit, {
    onFailure: (cause) => Option.getOrNull(Cause.failureOption(cause)),
    onSuccess: () => null,
  });

interface WorkspaceOptions {
  readonly name: string;
  readonly slug: string;
  readonly emailDomain?: string;
  readonly letUsersJoinByDomain?: boolean;
}

const createWorkspace = Effect.fn("test.createWorkspace")(function* (options: WorkspaceOptions) {
  const db = yield* PrismaService;

  return yield* db.organization.create({
    data: {
      name: options.name,
      slug: options.slug,
      emailDomain: options.emailDomain ?? null,
      letUsersJoinByDomain: options.letUsersJoinByDomain ?? false,
    },
    select: { id: true },
  });
});

const readWorkspace = Effect.fn("test.readWorkspace")(function* (organizationId: string) {
  const db = yield* PrismaService;

  return yield* db.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { emailDomain: true, letUsersJoinByDomain: true, emailDomainClaimedAt: true },
  });
});

describe("previewDomainClaim", () => {
  it.effect("rejects input that is not shaped like a domain", () =>
    run(
      Effect.gen(function* () {
        const preview = yield* previewDomainClaim({
          domain: "  ACME  ",
          ownerEmail: "owner@acme.com",
        });

        expect(preview).toStrictEqual({ domain: "acme", claimable: false, reason: "invalid" });
      }),
    ),
  );

  it.effect("rejects public email domains", () =>
    run(
      Effect.gen(function* () {
        const preview = yield* previewDomainClaim({
          domain: "gmail.com",
          ownerEmail: "owner@gmail.com",
        });

        expect(preview).toStrictEqual({ domain: "gmail.com", claimable: false, reason: "public" });
      }),
    ),
  );

  it.effect("rejects a domain that does not match the owner email", () =>
    run(
      Effect.gen(function* () {
        const preview = yield* previewDomainClaim({
          domain: "acme.com",
          ownerEmail: "owner@other.com",
        });

        expect(preview).toStrictEqual({ domain: "acme.com", claimable: false, reason: "mismatch" });
      }),
    ),
  );

  it.effect("rejects a domain that another workspace already holds", () =>
    run(
      Effect.gen(function* () {
        yield* createWorkspace({ name: "Acme", slug: "acme", emailDomain: "acme.com" });

        const preview = yield* previewDomainClaim({
          domain: "ACME.com",
          ownerEmail: "owner@acme.com",
        });

        expect(preview).toStrictEqual({ domain: "acme.com", claimable: false, reason: "claimed" });
      }),
    ),
  );

  it.effect("accepts an unclaimed domain that matches the owner email", () =>
    run(
      Effect.gen(function* () {
        const preview = yield* previewDomainClaim({
          domain: "acme.com",
          ownerEmail: "owner@acme.com",
        });

        expect(preview).toStrictEqual({ domain: "acme.com", claimable: true, reason: null });
      }),
    ),
  );
});

describe("claimDomain", () => {
  it.effect("writes the domain, the join setting and the claim time", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({ name: "Acme", slug: "acme" });

        const claimed = yield* claimDomain({
          organizationId: workspace.id,
          ownerEmail: "owner@acme.com",
          domain: "Acme.com",
          autoJoin: true,
        });

        expect(claimed).toStrictEqual({ domain: "acme.com" });

        const stored = yield* readWorkspace(workspace.id);

        expect(stored.emailDomain).toBe("acme.com");
        expect(stored.letUsersJoinByDomain).toBe(true);
        expect(stored.emailDomainClaimedAt).toBeInstanceOf(Date);
      }),
    ),
  );

  it.effect("fails when another workspace already holds the domain", () =>
    run(
      Effect.gen(function* () {
        const holder = yield* createWorkspace({ name: "Acme", slug: "acme" });
        const other = yield* createWorkspace({ name: "Acme Two", slug: "acme-two" });

        yield* claimDomain({
          organizationId: holder.id,
          ownerEmail: "owner@acme.com",
          domain: "acme.com",
          autoJoin: false,
        });

        const exit = yield* Effect.exit(
          claimDomain({
            organizationId: other.id,
            ownerEmail: "second@acme.com",
            domain: "acme.com",
            autoJoin: false,
          }),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(failureOf(exit)).toMatchObject({
          _tag: "DomainAlreadyClaimed",
          domain: "acme.com",
        });

        const stored = yield* readWorkspace(other.id);

        expect(stored.emailDomain).toBeNull();
      }),
    ),
  );

  it.effect("fails with a typed error for a public domain", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({ name: "Acme", slug: "acme" });

        const exit = yield* Effect.exit(
          claimDomain({
            organizationId: workspace.id,
            ownerEmail: "owner@gmail.com",
            domain: "gmail.com",
            autoJoin: false,
          }),
        );

        expect(failureOf(exit)).toMatchObject({
          _tag: "DomainNotClaimable",
          reason: "public",
        });
      }),
    ),
  );
});

describe("releaseDomain", () => {
  it.effect("returns the previous domain and clears the claim", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({
          name: "Acme",
          slug: "acme",
          emailDomain: "acme.com",
          letUsersJoinByDomain: true,
        });

        const released = yield* releaseDomain(workspace.id);

        expect(released).toStrictEqual(Option.some("acme.com"));

        const stored = yield* readWorkspace(workspace.id);

        expect(stored.emailDomain).toBeNull();
        expect(stored.letUsersJoinByDomain).toBe(false);
        expect(stored.emailDomainClaimedAt).toBeNull();
      }),
    ),
  );

  it.effect("returns none when nothing was claimed", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({ name: "Acme", slug: "acme" });

        const released = yield* releaseDomain(workspace.id);

        expect(released).toStrictEqual(Option.none());
      }),
    ),
  );
});

describe("setDomainAutoJoin", () => {
  it.effect("fails when the workspace has not claimed a domain", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({ name: "Acme", slug: "acme" });

        const exit = yield* Effect.exit(
          setDomainAutoJoin({ organizationId: workspace.id, enabled: true }),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(failureOf(exit)).toMatchObject({
          _tag: "DomainNotClaimable",
          reason: "unclaimed",
        });
      }),
    ),
  );

  it.effect("toggles the join setting for a claimed domain", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({
          name: "Acme",
          slug: "acme",
          emailDomain: "acme.com",
        });

        const result = yield* setDomainAutoJoin({ organizationId: workspace.id, enabled: true });

        expect(result).toStrictEqual({ domain: "acme.com", enabled: true });

        const stored = yield* readWorkspace(workspace.id);

        expect(stored.letUsersJoinByDomain).toBe(true);
      }),
    ),
  );
});

describe("findAutoJoinWorkspaceForEmail", () => {
  it.effect("returns none while joining by domain is switched off", () =>
    run(
      Effect.gen(function* () {
        yield* createWorkspace({
          name: "Acme",
          slug: "acme",
          emailDomain: "acme.com",
          letUsersJoinByDomain: false,
        });

        const found = yield* findAutoJoinWorkspaceForEmail("owner@acme.com");

        expect(found).toStrictEqual(Option.none());
      }),
    ),
  );

  it.effect("returns none for a public email domain", () =>
    run(
      Effect.gen(function* () {
        const found = yield* findAutoJoinWorkspaceForEmail("owner@gmail.com");

        expect(found).toStrictEqual(Option.none());
      }),
    ),
  );

  it.effect("returns the workspace while joining by domain is switched on", () =>
    run(
      Effect.gen(function* () {
        const workspace = yield* createWorkspace({
          name: "Acme",
          slug: "acme",
          emailDomain: "acme.com",
          letUsersJoinByDomain: true,
        });

        const found = yield* findAutoJoinWorkspaceForEmail("Owner@Acme.com");

        expect(found).toStrictEqual(
          Option.some({
            id: workspace.id,
            name: "Acme",
            slug: "acme",
            logo: null,
            imageTransformedAt: null,
          }),
        );
      }),
    ),
  );
});
