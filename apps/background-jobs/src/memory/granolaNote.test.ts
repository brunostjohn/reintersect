import type { GranolaNotePointer } from "@reintersect/effect/schema";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { GranolaClient, sealIntegrationSecrets } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Logger, Option } from "effect";
import { hydrateGranolaPointer } from "#memory/granolaNote";

const API_KEY = "grn_workspace_key";
const NOTE_ID = "not_1";
const FABIA = { name: "Fabia Becaus", email: "fabia@reintersect.com" };

const POINTER = {
  _tag: "granolaNotePointer",
  externalRef: "granola:meeting:not_1:2026-09-16",
  eventId: "evt_1",
  noteId: NOTE_ID,
  eventType: "note.generated",
} as const satisfies GranolaNotePointer;

const NOTE = {
  id: NOTE_ID,
  title: "Weekly sync",
  owner: FABIA,
  created_at: "2026-09-16T10:00:00Z",
  updated_at: "2026-09-16T11:00:00Z",
  web_url: "https://notes.granola.ai/d/498ec160-5071-449f-8d24-6baad04e49f7",
  calendar_event: null,
  attendees: [FABIA],
  folder_membership: [{ id: "fol_1", name: "Design", parent_folder_id: null }],
  summary_text: "We shipped the memory extras.",
  summary_markdown: "**We shipped the memory extras.**",
  transcript: [
    {
      speaker: { source: "microphone", attribution: "Fabia Becaus" },
      text: "We ship the meeting memories on Friday.",
      start_time: "2026-09-16T10:00:00Z",
      end_time: "2026-09-16T10:00:05Z",
    },
  ],
};

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: Array<CapturedLog>) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

interface SentRequest {
  readonly authorization: string;
  readonly url: string;
}

interface GranolaStubOptions {
  readonly reply: () => Response;
  readonly sent: Array<SentRequest>;
}

const granolaStub = ({ reply, sent }: GranolaStubOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      sent.push({ authorization: request.headers.authorization ?? "", url: request.url });

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply()));
    }),
  );

  return Layer.mergeAll(http, GranolaClient.Default.pipe(Layer.provide(http)));
};

const noteResponse = () =>
  new Response(JSON.stringify(NOTE), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const missingNoteResponse = () => new Response(null, { status: 404 });

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), AppSecretsEncryptionTestLayer);

const seedGranolaIntegration = Effect.fn("test.seedGranolaIntegration")(function* () {
  const db = yield* PrismaService;

  const specifics = yield* sealIntegrationSecrets(
    { tier: "workspace", ownerId: REINTERSECT_ORG_ID, provider: "Granola" },
    { accessToken: API_KEY },
  );

  yield* db.workspaceIntegration.create({
    data: {
      id: "granola-note-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      installedByMemberId: BRUNO_MEMBER_ID,
      status: "Active",
      granolaProviderSpecifics: { create: specifics },
    },
  });
});

describe("hydrateGranolaPointer", () => {
  it.effect(
    "answers none and warns when the workspace has no active Granola integration",
    () =>
      Effect.gen(function* () {
        const logs: Array<CapturedLog> = [];
        const sent: Array<SentRequest> = [];

        const hydrated = yield* hydrateGranolaPointer({
          organizationId: REINTERSECT_ORG_ID,
          pointer: POINTER,
        }).pipe(
          Effect.provide(
            Layer.mergeAll(captureLogs(logs), granolaStub({ reply: noteResponse, sent })),
          ),
        );

        expect(Option.isNone(hydrated)).toBe(true);
        expect(sent).toHaveLength(0);
        expect(logs.map(({ level }) => level)).toContain("WARN");
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a Granola note without an active integration",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the note with the stored key and maps it into a connector event",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedGranolaIntegration();

        const hydrated = yield* hydrateGranolaPointer({
          organizationId: REINTERSECT_ORG_ID,
          pointer: POINTER,
        }).pipe(Effect.provide(granolaStub({ reply: noteResponse, sent })));
        const event = Option.getOrNull(hydrated);

        expect(sent[0]?.url).toBe("https://public-api.granola.ai/v1/notes/not_1");
        expect(sent[0]?.authorization).toBe(`Bearer ${API_KEY}`);
        expect(event?.url).toBe("https://notes.granola.ai/d/498ec160-5071-449f-8d24-6baad04e49f7");
        expect(event).toMatchObject({
          provider: "granola",
          externalRef: "granola:meeting:not_1:2026-09-16",
          eventId: "evt_1",
          action: "generated",
          title: "Weekly sync",
          url: "https://notes.granola.ai/d/498ec160-5071-449f-8d24-6baad04e49f7",
          granola: { folderIds: ["fol_1"] },
        });
        expect(event?.comments).toMatchObject([
          {
            author: { name: "Fabia Becaus", email: "fabia@reintersect.com" },
            body: "We ship the meeting memories on Friday.",
          },
        ]);
        expect(JSON.stringify(event)).not.toContain(API_KEY);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "answers none and warns without the key when Granola does not return the note",
    () =>
      Effect.gen(function* () {
        const logs: Array<CapturedLog> = [];
        const sent: Array<SentRequest> = [];

        yield* seedGranolaIntegration();

        const hydrated = yield* hydrateGranolaPointer({
          organizationId: REINTERSECT_ORG_ID,
          pointer: POINTER,
        }).pipe(
          Effect.provide(
            Layer.mergeAll(captureLogs(logs), granolaStub({ reply: missingNoteResponse, sent })),
          ),
        );

        expect(Option.isNone(hydrated)).toBe(true);
        expect(sent).toHaveLength(1);
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Granola did not answer with the note behind this event",
        );
        expect(JSON.stringify(logs)).not.toContain(API_KEY);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
