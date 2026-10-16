import type { GranolaReferenceTarget } from "#schema/externalReferences/granola";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Cause, Effect, Exit, Fiber, Layer, Option, TestClock } from "effect";
import { GranolaClient, type GranolaNote } from "#services/granola/index";
import { sealIntegrationSecrets } from "#services/integrations/secrets";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { GranolaReferences } from "./index";

const NOTE_ID = "not_1d3tmYTlCICgjy";

const DOCUMENT_ID = "f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c";

const SHARE_TOKEN = "0c4181d7-a28c-4fa7-ac9a-736ac983924c";

const DOCUMENT_URL = `https://notes.granola.ai/d/${DOCUMENT_ID}`;

const OWNER = { name: "Oat Benson", email: "oat@granola.ai" };

const NOTE = {
  id: NOTE_ID,
  object: "note",
  title: "Quarterly yoghurt budget review",
  owner: OWNER,
  created_at: "2026-01-27T15:30:00Z",
  updated_at: "2026-01-27T16:45:00Z",
  web_url: DOCUMENT_URL,
  calendar_event: {
    event_title: "Quarterly yoghurt budget review",
    invitees: [{ email: "raisin@granola.ai" }],
    organiser: "oat@granola.ai",
    calendar_event_id: "2su99n6iiik37iiknmb5t4fkfh_20260127T153000Z",
    scheduled_start_time: "2026-01-27T15:30:00Z",
    scheduled_end_time: "2026-01-27T16:30:00Z",
  },
  attendees: [OWNER],
  folder_membership: [
    {
      id: "fol_4y6LduVdwSKC27",
      object: "folder",
      name: "Top secret recipes",
      parent_folder_id: null,
    },
  ],
  summary_text: "The quarterly yoghurt budget review was a success.",
  summary_markdown: "## Quarterly Yoghurt Budget Review\n\nWe spent one hundred thousand.",
  transcript: [],
} satisfies GranolaNote;

const NOTES_PAGE = {
  notes: [
    {
      id: NOTE_ID,
      object: "note",
      title: NOTE.title,
      owner: OWNER,
      created_at: NOTE.created_at,
      updated_at: NOTE.updated_at,
    },
  ],
  hasMore: false,
  cursor: null,
};

const NOTE_TARGET = {
  provider: "granola",
  kind: "note",
  identifier: NOTE_ID,
  url: `https://notes.granola.ai/d/${NOTE_ID}`,
} satisfies GranolaReferenceTarget;

const SHARE_TARGET = {
  provider: "granola",
  kind: "share",
  identifier: SHARE_TOKEN,
  url: `https://notes.granola.ai/t/${SHARE_TOKEN}`,
} satisfies GranolaReferenceTarget;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const share = (location: string | null) =>
  new Response("", { status: 302, ...(location === null ? {} : { headers: { location } }) });

interface FixtureOptions {
  readonly connection?: "missing" | "inactive" | "revoked" | "lostAccess";
  readonly knownNote?: boolean;
  readonly onRequest?: (url: string) => void;
  readonly reply?: (request: HttpClientRequest.HttpClientRequest) => Response;
  readonly stall?: boolean;
}

const defaultReply = (request: HttpClientRequest.HttpClientRequest) => {
  if (request.url.startsWith("https://notes.granola.ai/t/")) return share(DOCUMENT_URL);
  if (request.url.endsWith("/v1/notes")) return json(NOTES_PAGE);

  return json(NOTE);
};

const prismaFixture = (options: FixtureOptions) =>
  Effect.gen(function* () {
    const sealed = yield* sealIntegrationSecrets(
      { tier: "workspace", ownerId: "org_1", provider: "Granola" },
      {
        accessToken: "grn_workspace_key",
        revokedAt: options.connection === "revoked" ? new Date(0) : null,
      },
    );
    const integration = {
      status: options.connection === "inactive" ? "Disconnected" : "Active",
      refreshFailedAt:
        options.connection === "lostAccess" ? new Date("2026-10-01T08:00:00.000Z") : null,
      granolaProviderSpecifics: sealed,
    };

    return {
      connectorResource: {
        findFirst: ({ where }: Prisma.ConnectorResourceFindFirstArgs) => {
          expect(where?.organizationId).toBe("org_1");

          return Effect.succeed(
            options.knownNote && where?.url === DOCUMENT_URL
              ? { externalRef: `granola:note:${NOTE_ID}`, details: { noteId: NOTE_ID } }
              : null,
          );
        },
      },
      workspaceIntegration: {
        findUnique: (args: unknown) => {
          expect(args).toEqual({
            where: { organizationId_provider: { organizationId: "org_1", provider: "Granola" } },
            include: { granolaProviderSpecifics: true },
          });

          return Effect.succeed(options.connection === "missing" ? null : integration);
        },
      },
    } as never;
  });

const fixture = (options: FixtureOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.gen(function* () {
        options.onRequest?.(request.url);
        if (request.url.startsWith("https://public-api.granola.ai/"))
          expect(request.headers.authorization).toBe("Bearer grn_workspace_key");
        if (options.stall) return yield* Effect.never;

        return HttpClientResponse.fromWeb(request, (options.reply ?? defaultReply)(request));
      }),
    ),
  );

  return Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.effect(PrismaService, prismaFixture(options)).pipe(
      Layer.provide(AppSecretsEncryptionTestLayer),
    ),
    Layer.succeed(WorkspaceIntegrations, {
      begin: () => Effect.die("Unused"),
      complete: () => Effect.die("Unused"),
      findSetup: () => Effect.succeed(Option.none()),
      reconcileWebhook: () => Effect.succeed({ reconciled: 0 }),
      ensureFreshForOrg: (args) => {
        expect(args).toEqual({ orgId: "org_1", providers: ["Granola"] });

        return Effect.succeed([]);
      },
    }),
    GranolaClient.Default.pipe(Layer.provide(http)),
  );
};

const resolve = (target: GranolaReferenceTarget, options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const service = yield* GranolaReferences;

    return yield* service.resolve({ orgId: "org_1", target });
  }).pipe(Effect.provide(GranolaReferences.Default.pipe(Layer.provide(fixture(options)))));

const expectFailure = <A, E>(exit: Exit.Exit<A, E>, tag: string) => {
  expect(Exit.isFailure(exit)).toBe(true);
  if (Exit.isFailure(exit))
    expect(Option.getOrThrow(Cause.failureOption(exit.cause))).toMatchObject({ _tag: tag });
  expect(JSON.stringify(exit)).not.toContain("grn_workspace_key");
};

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrThrow(Cause.failureOption(exit.cause)) : undefined;

describe("Granola reference resolution", () => {
  it.effect("reads a note through the workspace connection", () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const resolved = yield* resolve(NOTE_TARGET, { onRequest: (url) => urls.push(url) });

      expect(resolved.target).toStrictEqual(NOTE_TARGET);
      expect(resolved.details).toStrictEqual({
        provider: "granola",
        identifier: NOTE_ID,
        url: DOCUMENT_URL,
        title: "Quarterly yoghurt budget review",
        description: "## Quarterly Yoghurt Budget Review\n\nWe spent one hundred thousand.",
        noteId: NOTE_ID,
        documentId: DOCUMENT_ID,
        folderIds: ["fol_4y6LduVdwSKC27"],
        folderNames: ["Top secret recipes"],
        attendees: [{ name: "Oat Benson", email: "oat@granola.ai" }],
        calendarTitle: "Quarterly yoghurt budget review",
        startedAt: "2026-01-27T15:30:00Z",
        durationMinutes: 60,
        transcriptAvailable: false,
        ownerName: "Oat Benson",
      });
      expect(urls).toStrictEqual([`https://public-api.granola.ai/v1/notes/${NOTE_ID}`]);
    }),
  );

  it.effect.each(["resolve", "readNoteMaterial"] as const)(
    "%s reads a stored document by its known API note ID without scanning notes",
    (operation) =>
      Effect.gen(function* () {
        const urls: string[] = [];

        yield* Effect.gen(function* () {
          const service = yield* GranolaReferences;

          yield* service[operation]({
            orgId: "org_1",
            target: { ...NOTE_TARGET, identifier: DOCUMENT_ID, url: DOCUMENT_URL },
          });
        }).pipe(
          Effect.provide(
            GranolaReferences.Default.pipe(
              Layer.provide(
                fixture({
                  knownNote: true,
                  onRequest: (url) => urls.push(url),
                  reply: (request) => {
                    expect(Object.fromEntries(request.urlParams).include).toBe(
                      operation === "readNoteMaterial" ? "transcript" : undefined,
                    );

                    return request.url.endsWith(`/v1/notes/${NOTE_ID}`)
                      ? json(NOTE)
                      : json({ message: "Unexpected note scan" }, 404);
                  },
                }),
              ),
            ),
          ),
        );

        expect(urls).toStrictEqual([`https://public-api.granola.ai/v1/notes/${NOTE_ID}`]);
      }),
  );

  it.effect("answers a share token with the note it names", () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const resolved = yield* resolve(SHARE_TARGET, { onRequest: (url) => urls.push(url) });

      expect(resolved.target).toStrictEqual(NOTE_TARGET);
      expect(resolved.details.noteId).toBe(NOTE_ID);
      expect(urls[0]).toBe(`https://notes.granola.ai/t/${SHARE_TOKEN}`);
    }),
  );

  it.effect("reports a share token the workspace cannot follow as missing", () =>
    Effect.gen(function* () {
      const exit = yield* resolve(SHARE_TARGET, { reply: () => share(null) }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceNotFound");
    }),
  );

  it.effect("reports a document no note in the workspace carries as missing", () =>
    Effect.gen(function* () {
      const exit = yield* resolve(
        {
          ...SHARE_TARGET,
          kind: "note",
          identifier: SHARE_TOKEN,
          url: `https://notes.granola.ai/d/${SHARE_TOKEN}`,
        },
        { reply: (request) => (request.url.endsWith("/v1/notes") ? json(NOTES_PAGE) : json(NOTE)) },
      ).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceNotFound");
    }),
  );

  it.effect("turns a removed note into a not-found leaf", () =>
    Effect.gen(function* () {
      const exit = yield* resolve(NOTE_TARGET, {
        reply: () => json({ message: "Not found" }, 404),
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceNotFound");
    }),
  );

  it.effect("defers a throttled workspace with a future deadline", () =>
    Effect.gen(function* () {
      const fiber = yield* resolve(NOTE_TARGET, {
        reply: () => json({ message: "Slow down" }, 429),
      }).pipe(Effect.fork);

      yield* TestClock.adjust("5 seconds");
      const exit = yield* Fiber.await(fiber);

      expectFailure(exit, "ExternalReferenceRateLimited");
      expect(failureOf(exit)).toMatchObject({ retryAt: 30_000 });
    }),
  );

  it.effect("asks for a connection before reading a note", () =>
    Effect.gen(function* () {
      const missing = yield* resolve(NOTE_TARGET, { connection: "missing" }).pipe(Effect.exit);
      const inactive = yield* resolve(NOTE_TARGET, { connection: "inactive" }).pipe(Effect.exit);
      const revoked = yield* resolve(NOTE_TARGET, { connection: "revoked" }).pipe(Effect.exit);

      expectFailure(missing, "ExternalReferenceDisconnected");
      expectFailure(inactive, "ExternalReferenceDisconnected");
      expectFailure(revoked, "ExternalReferenceDisconnected");
    }),
  );

  it.effect("asks for a reconnect without calling Granola once the key was refused", () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const exit = yield* resolve(NOTE_TARGET, {
        connection: "lostAccess",
        onRequest: (url) => urls.push(url),
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceDisconnected");
      expect(failureOf(exit)).toMatchObject({
        message: "The Granola connection needs to be reconnected in Settings",
      });
      expect(urls).toStrictEqual([]);
    }),
  );

  it.effect("tells the caller to reconnect when Granola refuses the workspace key", () =>
    Effect.gen(function* () {
      const exit = yield* resolve(NOTE_TARGET, {
        reply: () => json({ message: "Unauthorized" }, 401),
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceDisconnected");
      expect(failureOf(exit)).toMatchObject({
        message: "The Granola connection needs to be reconnected in Settings",
      });
    }),
  );

  it.effect("refuses a target whose url does not name its note", () =>
    Effect.gen(function* () {
      const exit = yield* resolve({
        ...NOTE_TARGET,
        url: "https://notes.granola.ai/d/not_somethingelse",
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceInvalidTarget");
    }),
  );

  it.effect("times out a stalled provider call", () =>
    Effect.gen(function* () {
      const fiber = yield* resolve(NOTE_TARGET, { stall: true }).pipe(Effect.fork);

      yield* TestClock.adjust("11 seconds");
      expectFailure(yield* Fiber.await(fiber), "ExternalReferenceUnavailable");
    }),
  );
});
