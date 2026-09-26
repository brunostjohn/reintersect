import type {
  ConnectorResourceProviderValue,
  IntegrationProviderValue,
} from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { connectorResourceQueries } from "#queries/connectorResources";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

type Session = typeof ctx;

const GRANOLA_DOCUMENT_ID = "3f0d6f26-5c2a-4a6c-9a9e-1b9d0f6a7c11";
const GRANOLA_URL = `https://granola.ai/d/${GRANOLA_DOCUMENT_ID}`;

interface SeedOptions {
  externalRef: string;
  organizationId?: string;
  provider?: ConnectorResourceProviderValue;
  title?: string;
  url?: string;
  externalUpdatedAt?: Date;
  goneAt?: Date;
  syncedAt?: Date | null;
}

const seedResource = (options: SeedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const organizationId = options.organizationId ?? REINTERSECT_ORG_ID;

    return yield* db.connectorResource.create({
      data: {
        organizationId,
        provider: options.provider ?? "Linear",
        externalRef: options.externalRef,
        url: options.url ?? `https://linear.app/reintersect/issue/${options.externalRef}`,
        title: options.title ?? `Issue ${options.externalRef}`,
        description: "",
        state: "In Progress",
        details: { _tag: "linear", kind: "issue", identifier: options.externalRef },
        externalUpdatedAt: options.externalUpdatedAt ?? null,
        goneAt: options.goneAt ?? null,
        syncedAt: options.syncedAt === undefined ? new Date("2026-09-01T00:00:00.000Z") : null,
      },
    });
  });

interface RefLookup {
  externalRef: string;
  provider?: ConnectorResourceProviderValue;
  url?: string;
}

const byRef = ({ externalRef, provider = "Linear", url = "" }: RefLookup, session: Session = ctx) =>
  runZQL(connectorResourceQueries.byRef.fn({ args: { externalRef, provider, url }, ctx: session }));

interface RefsLookup {
  externalRefs: ReadonlyArray<string>;
  provider?: ConnectorResourceProviderValue;
}

const byRefs = ({ externalRefs, provider = "Web" }: RefsLookup, session: Session = ctx) =>
  runZQL(connectorResourceQueries.byRefs.fn({ args: { externalRefs, provider }, ctx: session }));

const seedWebPage = (path: string, organizationId?: string) =>
  seedResource({
    externalRef: `web:https://example.com/${path}`,
    organizationId,
    provider: "Web",
    title: path,
    url: `https://example.com/${path}`,
  });

interface SearchLookup {
  query: string;
  limit?: number;
  provider?: IntegrationProviderValue;
}

const search = ({ limit = 20, provider = "Linear", query }: SearchLookup, session: Session = ctx) =>
  runZQL(connectorResourceQueries.search.fn({ args: { limit, provider, query }, ctx: session }));

describe("connectorResources.byRef", () => {
  it.effect(
    "answers a granola document reference with the note record stored under the same url",
    () =>
      Effect.gen(function* () {
        const note = yield* seedResource({
          externalRef: "granola:note:not_a1b2c3d4e5f6g7",
          provider: "Granola",
          title: "Launch retro notes",
          url: GRANOLA_URL,
        });
        yield* seedResource({
          externalRef: "granola:note:not_z9y8x7w6v5u4t3",
          provider: "Granola",
          title: "Another meeting",
          url: "https://granola.ai/d/9b1c2d3e-4f50-4a6b-8c7d-2e3f4a5b6c7d",
        });

        const found = yield* byRef({
          externalRef: `granola:doc:${GRANOLA_DOCUMENT_ID}`,
          provider: "Granola",
          url: GRANOLA_URL,
        });

        expect(found?.id).toBe(note.id);
        expect(found).toMatchObject({ externalRef: note.externalRef, url: GRANOLA_URL });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "answers by reference alone when the node carries no url",
    () =>
      Effect.gen(function* () {
        const issue = yield* seedResource({ externalRef: "linear:issue:PLT-41" });

        expect((yield* byRef({ externalRef: "linear:issue:PLT-41" }))?.id).toBe(issue.id);
        expect(yield* byRef({ externalRef: "linear:issue:PLT-42" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "answers a web page reference by its normalized url",
    () =>
      Effect.gen(function* () {
        const page = yield* seedResource({
          externalRef: "web:https://example.com/launch-notes",
          provider: "Web",
          title: "Launch notes",
          url: "https://example.com/launch-notes",
        });

        const found = yield* byRef({
          externalRef: "web:https://example.com/launch-notes",
          provider: "Web",
          url: "https://example.com/launch-notes",
        });

        expect(found?.id).toBe(page.id);
        expect(found?.provider).toBe("Web");
        expect(
          yield* byRef({ externalRef: "web:https://example.com/launch-notes", provider: "Linear" }),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps another workspace's record and another provider's record out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedResource({
          externalRef: "linear:issue:PLT-50",
          organizationId: SANDBOX_ORG_ID,
        });
        yield* seedResource({
          externalRef: "github:repository:acme/repo",
          provider: "Github",
          url: "https://github.com/acme/repo",
        });
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        expect(yield* byRef({ externalRef: "linear:issue:PLT-50" })).toBeUndefined();
        expect(
          yield* byRef({
            externalRef: "github:repository:acme/repo",
            provider: "Linear",
            url: "https://github.com/acme/repo",
          }),
        ).toBeUndefined();
        expect(
          yield* byRef(
            { externalRef: "linear:issue:PLT-50" },
            { ...ctx, memberId: sandboxMember.id },
          ),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still answers with a removed record so the chip can say so",
    () =>
      Effect.gen(function* () {
        const gone = yield* seedResource({
          externalRef: "linear:issue:PLT-60",
          goneAt: new Date("2026-09-10T00:00:00.000Z"),
        });

        const found = yield* byRef({ externalRef: "linear:issue:PLT-60" });

        expect(found?.id).toBe(gone.id);
        expect(found?.goneAt).not.toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("connectorResources.byRefs", () => {
  it.effect(
    "answers only the caller's workspace records for the requested refs",
    () =>
      Effect.gen(function* () {
        const first = yield* seedWebPage("first");
        const second = yield* seedWebPage("second");
        yield* seedWebPage("first", SANDBOX_ORG_ID);

        const found = yield* byRefs({
          externalRefs: [
            "web:https://example.com/first",
            "web:https://example.com/second",
            "web:https://example.com/first",
            "web:https://example.com/unknown",
          ],
        });

        expect(found).toHaveLength(2);
        expect(new Set(found.map(({ id }) => id))).toStrictEqual(new Set([first.id, second.id]));
        expect(
          yield* byRefs({ externalRefs: ["web:https://example.com/first"], provider: "Linear" }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "answers nothing for an empty ref list",
    () =>
      Effect.gen(function* () {
        yield* seedWebPage("first");

        expect(yield* byRefs({ externalRefs: [] })).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reads at most one hundred refs",
    () =>
      Effect.gen(function* () {
        const paths = Array.from({ length: 101 }, (_, index) => `page-${index}`);
        yield* Effect.forEach(paths, (path) => seedWebPage(path), { discard: true });

        const found = yield* byRefs({
          externalRefs: paths.map((path) => `web:https://example.com/${path}`),
        });

        expect(found).toHaveLength(100);
        expect(found.map(({ title }) => title)).not.toContain("page-100");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("connectorResources.search", () => {
  it.effect(
    "matches titles case-insensitively, leaves removed records out, and caps the page",
    () =>
      Effect.gen(function* () {
        yield* Effect.forEach(
          Array.from({ length: 25 }, (_, index) => index),
          (index) =>
            seedResource({
              externalRef: `linear:issue:SRCH-${index + 1}`,
              title: `Composer draft ${index + 1}`,
              externalUpdatedAt: new Date(Date.UTC(2026, 0, index + 1)),
            }),
          { discard: true },
        );
        yield* seedResource({
          externalRef: "linear:issue:SRCH-GONE",
          title: "Composer draft removed",
          externalUpdatedAt: new Date(Date.UTC(2026, 5, 1)),
          goneAt: new Date("2026-09-10T00:00:00.000Z"),
        });
        yield* seedResource({ externalRef: "linear:issue:SRCH-OTHER", title: "Unrelated work" });

        const page = yield* search({ query: "composer DRAFT" });

        expect(page).toHaveLength(20);
        expect(page[0]?.title).toBe("Composer draft 25");
        expect(page.map(({ title }) => title)).not.toContain("Composer draft removed");
        expect(page.map(({ title }) => title)).not.toContain("Unrelated work");
        expect(yield* search({ query: "composer", limit: 3 })).toHaveLength(3);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gives a reader outside the workspace nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedResource({ externalRef: "linear:issue:SRCH-90", title: "Retry timeouts" });
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        expect(yield* search({ query: "retry" })).toHaveLength(1);
        expect(
          yield* search({ query: "retry" }, { ...ctx, memberId: sandboxMember.id }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
