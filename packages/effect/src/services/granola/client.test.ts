import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option, Redacted } from "effect";
import { GranolaClient } from "#services/granola/client";

const API_KEY = Redacted.make("grn_workspace_key");

const NOTE_ID = "not_1d3tmYTlCICgjy";

const OWNER = { name: "Oat Benson", email: "oat@granola.ai" };

const TRANSCRIPT_ITEM = {
  speaker: { source: "microphone", attribution: "me" },
  text: "We spent one hundred thousand on yoghurt.",
  start_time: "2026-01-27T15:30:00Z",
  end_time: "2026-01-27T15:30:05Z",
};

const NOTE = {
  id: NOTE_ID,
  object: "note",
  title: "Quarterly yoghurt budget review",
  owner: OWNER,
  created_at: "2026-01-27T15:30:00Z",
  updated_at: "2026-01-27T16:45:00Z",
  web_url: "https://notes.granola.ai/d/f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c",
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
      space_id: "spa_dPwjXQCnwXOfDp",
    },
  ],
  space_membership: [{ id: "spa_dPwjXQCnwXOfDp", object: "space", name: "Granola" }],
  summary_text: "The quarterly yoghurt budget review was a success.",
  summary_markdown: "## Quarterly Yoghurt Budget Review",
  private_notes_text: null,
  private_notes_markdown: null,
  transcript: [TRANSCRIPT_ITEM],
};

const SHARED_NOTE_ID = "not_qnfhY5jwhOVYis";

const SHARED_DOCUMENT_ID = "8e1aa2d5-e590-4b54-8279-1939d0e96891";

const SHARED_NOTE = {
  ...NOTE,
  id: SHARED_NOTE_ID,
  title: "Almond milk pivot",
  web_url: `https://notes.granola.ai/d/${SHARED_DOCUMENT_ID}`,
  transcript: null,
};

const noteSummary = ({ id, title }: { readonly id: string; readonly title: string }) => ({
  id,
  object: "note",
  title,
  owner: OWNER,
  created_at: "2026-01-27T15:30:00Z",
  updated_at: "2026-01-27T16:45:00Z",
});

interface SentRequest {
  readonly authorization: string;
  readonly method: string;
  readonly params: Record<string, string>;
  readonly url: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

const SHARE_TOKEN = "7c874ba8-daeb-4dd2-b395-5ee2d4c55118";

const SHARE_TOKEN_URL = `https://notes.granola.ai/t/${SHARE_TOKEN}`;

interface StubOptions {
  readonly reply: (request: SentRequest) => Response;
  readonly sent: Array<SentRequest>;
}

const clientLayer = ({ reply, sent }: StubOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      const seen: SentRequest = {
        authorization: request.headers.authorization ?? "",
        method: request.method,
        params: Object.fromEntries(request.urlParams),
        url: request.url,
      };

      sent.push(seen);

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply(seen)));
    }),
  );

  return GranolaClient.Default.pipe(Layer.provide(http));
};

describe("GranolaClient", () => {
  const notesSent: Array<SentRequest> = [];

  it.effect("reads a page of notes with the workspace key", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const page = yield* granola.listNotes({ apiKey: API_KEY, updatedAfter: "2026-01-27" });

      expect(page.notes).toHaveLength(1);
      expect(page.notes[0]?.id).toBe(NOTE_ID);
      expect(notesSent[0]?.authorization).toBe("Bearer grn_workspace_key");
      expect(notesSent[0]?.url).toBe("https://public-api.granola.ai/v1/notes");
      expect(notesSent[0]?.params.updated_after).toBe("2026-01-27");
      expect(notesSent[0]?.params.page_size).toBe("30");
    }).pipe(
      Effect.provide(
        clientLayer({
          reply: () => json({ notes: [NOTE], hasMore: false, cursor: null }),
          sent: notesSent,
        }),
      ),
    ),
  );

  it.effect("reads a note with its inline transcript", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const { note, transcript } = yield* granola.getNote({ apiKey: API_KEY, noteId: NOTE_ID });

      expect(note.title).toBe("Quarterly yoghurt budget review");
      expect(note.folder_membership[0]?.id).toBe("fol_4y6LduVdwSKC27");
      expect(transcript).toHaveLength(1);
      expect(transcript[0]?.text).toBe(TRANSCRIPT_ITEM.text);
    }).pipe(Effect.provide(clientLayer({ reply: () => json(NOTE), sent: [] }))),
  );

  it.effect("reads note metadata without requesting a transcript", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];
      const result = yield* Effect.gen(function* () {
        const granola = yield* GranolaClient;

        return yield* granola.getNote({
          apiKey: API_KEY,
          noteId: NOTE_ID,
          withTranscript: false,
        });
      }).pipe(
        Effect.provide(
          clientLayer({
            sent,
            reply: (request) =>
              request.params.include === "transcript"
                ? json({}, 413)
                : json({ ...NOTE, transcript: null }),
          }),
        ),
      );

      expect(result.note.title).toBe(NOTE.title);
      expect(result.transcript).toEqual([]);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.params.include).toBeUndefined();
    }),
  );

  it.effect("pages the transcript when it is too large to return inline", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const { transcript } = yield* granola.getNote({ apiKey: API_KEY, noteId: NOTE_ID });

      expect(transcript).toHaveLength(2);
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: [],
          reply: (request) => {
            if (request.url.includes("/transcript")) {
              return json({
                transcript: [TRANSCRIPT_ITEM, TRANSCRIPT_ITEM],
                hasMore: false,
                cursor: null,
              });
            }

            return request.params.include === "transcript"
              ? json({}, 413)
              : json({ ...NOTE, transcript: null });
          },
        }),
      ),
    ),
  );

  const foldersSent: Array<SentRequest> = [];

  it.effect("follows the folder cursor to the last page", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const folders = yield* granola.listFolders(API_KEY);

      expect(folders.map(({ id }) => id)).toStrictEqual(["fol_1", "fol_2"]);
      expect(foldersSent).toHaveLength(2);
      expect(foldersSent[1]?.params.cursor).toBe("page-two");
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: foldersSent,
          reply: (request) =>
            request.params.cursor === "page-two"
              ? json({
                  folders: [{ id: "fol_2", name: "Weekly", parent_folder_id: "fol_1" }],
                  hasMore: false,
                  cursor: null,
                })
              : json({
                  folders: [{ id: "fol_1", name: "Design", parent_folder_id: null }],
                  hasMore: true,
                  cursor: "page-two",
                }),
        }),
      ),
    ),
  );

  it.effect("keeps the api key and the body out of every refusal", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const exit = yield* granola.getNote({ apiKey: API_KEY, noteId: NOTE_ID }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(JSON.stringify(exit)).not.toContain("grn_workspace_key");
      expect(JSON.stringify(exit)).not.toContain("secret note body");
      expect(exit.toString()).toContain("GranolaNotFoundError");
    }).pipe(
      Effect.provide(
        clientLayer({ reply: () => json({ message: "secret note body" }, 404), sent: [] }),
      ),
    ),
  );

  it.effect("names the refusal after the status Granola answered with", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const unauthorized = yield* granola.listNotes({ apiKey: API_KEY }).pipe(Effect.flip);

      expect(unauthorized._tag).toBe("GranolaUnauthorizedError");
      expect(unauthorized.status).toBe(401);
      expect(unauthorized.endpoint).toBe("GET /v1/notes");
    }).pipe(Effect.provide(clientLayer({ reply: () => json({}, 401), sent: [] }))),
  );

  const rateLimitedSent: Array<SentRequest> = [];

  it.live("retries a rate limited read before it gives up", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const failure = yield* granola.listNotes({ apiKey: API_KEY }).pipe(Effect.flip);

      expect(failure._tag).toBe("GranolaRateLimitedError");
      expect(failure.status).toBe(429);
      expect(rateLimitedSent).toHaveLength(3);
    }).pipe(Effect.provide(clientLayer({ reply: () => json({}, 429), sent: rateLimitedSent }))),
  );

  it.effect("treats a server error as an unavailable provider", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const failure = yield* granola.listFolders(API_KEY).pipe(Effect.flip);

      expect(failure._tag).toBe("GranolaUnavailableError");
      expect(failure.status).toBe(503);
    }).pipe(Effect.provide(clientLayer({ reply: () => json({}, 503), sent: [] }))),
  );

  const webhookSent: Array<SentRequest> = [];

  it.effect("registers a webhook endpoint and keeps its signing secret", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const created = yield* granola.createWebhookEndpoint({
        apiKey: API_KEY,
        events: ["note.generated"],
        scopes: ["workspace"],
        url: "https://example.com/granola-webhooks",
      });

      expect(created.id).toBe("whe_2mKr8fQxLp7Ta3");
      expect(Redacted.value(created.signing_secret)).toBe("whsec_example");
      expect(JSON.stringify(created)).not.toContain("whsec_example");
      expect(webhookSent[0]?.method).toBe("POST");
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: webhookSent,
          reply: () =>
            json(
              {
                id: "whe_2mKr8fQxLp7Ta3",
                object: "webhook_endpoint",
                url: "https://example.com/granola-webhooks",
                url_redacted: false,
                events: ["note.generated"],
                folder_ids: [],
                scopes: ["workspace"],
                enabled: true,
                created_at: "2026-01-27T15:30:00Z",
                signing_secret: "whsec_example",
              },
              201,
            ),
        }),
      ),
    ),
  );

  it.effect("treats a webhook endpoint that is already gone as deleted", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      yield* granola.deleteWebhookEndpoint({
        apiKey: API_KEY,
        webhookEndpointId: "whe_2mKr8fQxLp7Ta3",
      });
    }).pipe(Effect.provide(clientLayer({ reply: () => json({}, 404), sent: [] }))),
  );

  const documentSent: Array<SentRequest> = [];
  const indexSent: Array<SentRequest> = [];

  it.effect("answers a repeated share link lookup from the document index", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const first = yield* granola.findNoteByDocumentId({
        apiKey: API_KEY,
        documentId: SHARED_DOCUMENT_ID,
      });
      const listed = indexSent.filter(({ url }) => url.endsWith("/v1/notes")).length;
      const second = yield* granola.findNoteByDocumentId({
        apiKey: API_KEY,
        documentId: SHARED_DOCUMENT_ID,
      });

      expect(Option.map(first, (note) => note.id)).toStrictEqual(Option.some(SHARED_NOTE_ID));
      expect(Option.map(second, (note) => note.id)).toStrictEqual(Option.some(SHARED_NOTE_ID));
      expect(indexSent.filter(({ url }) => url.endsWith("/v1/notes"))).toHaveLength(listed);
      expect(indexSent.at(-1)?.url).toBe(
        `https://public-api.granola.ai/v1/notes/${SHARED_NOTE_ID}`,
      );
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: indexSent,
          reply: (request) => {
            if (request.url.endsWith(`/v1/notes/${SHARED_NOTE_ID}`)) return json(SHARED_NOTE);
            if (request.url.endsWith(`/v1/notes/${NOTE_ID}`)) return json(NOTE);

            return request.params.cursor === "page-two"
              ? json({
                  notes: [noteSummary({ id: SHARED_NOTE_ID, title: "Almond milk pivot" })],
                  hasMore: false,
                  cursor: null,
                })
              : json({
                  notes: [noteSummary({ id: NOTE_ID, title: "Quarterly yoghurt budget review" })],
                  hasMore: true,
                  cursor: "page-two",
                });
          },
        }),
      ),
    ),
  );

  it.effect("finds the note a share link points at by reading every note page", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const found = yield* granola.findNoteByDocumentId({
        apiKey: API_KEY,
        documentId: SHARED_DOCUMENT_ID,
      });

      expect(Option.map(found, (note) => note.id)).toStrictEqual(Option.some(SHARED_NOTE_ID));
      expect(documentSent.filter(({ url }) => url.endsWith("/v1/notes"))).toHaveLength(2);
      expect(documentSent.at(-1)?.url).toBe(
        `https://public-api.granola.ai/v1/notes/${SHARED_NOTE_ID}`,
      );
      expect(documentSent.at(-1)?.params.include).toBeUndefined();
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: documentSent,
          reply: (request) => {
            if (request.url.endsWith(`/v1/notes/${SHARED_NOTE_ID}`)) return json(SHARED_NOTE);
            if (request.url.endsWith(`/v1/notes/${NOTE_ID}`)) return json(NOTE);

            return request.params.cursor === "page-two"
              ? json({
                  notes: [noteSummary({ id: SHARED_NOTE_ID, title: "Almond milk pivot" })],
                  hasMore: false,
                  cursor: null,
                })
              : json({
                  notes: [noteSummary({ id: NOTE_ID, title: "Quarterly yoghurt budget review" })],
                  hasMore: true,
                  cursor: "page-two",
                });
          },
        }),
      ),
    ),
  );

  it.effect("gives back nothing when no note the key can read carries the share link", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const found = yield* granola.findNoteByDocumentId({
        apiKey: API_KEY,
        documentId: "0c4181d7-a28c-4fa7-ac9a-736ac983924c",
      });

      expect(found).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: [],
          reply: (request) =>
            request.url.endsWith(`/v1/notes/${NOTE_ID}`)
              ? json(NOTE)
              : json({
                  notes: [noteSummary({ id: NOTE_ID, title: "Quarterly yoghurt budget review" })],
                  hasMore: false,
                  cursor: null,
                }),
        }),
      ),
    ),
  );

  const shareSent: Array<SentRequest> = [];

  it.effect("reads the document a bare share link redirects to", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const documentId = yield* granola.resolveShareToken(SHARE_TOKEN);

      expect(documentId).toStrictEqual(Option.some(SHARED_DOCUMENT_ID));
      expect(shareSent[0]?.url).toBe(SHARE_TOKEN_URL);
      expect(shareSent[0]?.authorization).toBe("");
    }).pipe(
      Effect.provide(
        clientLayer({
          sent: shareSent,
          reply: () =>
            redirect(
              `https://notes.granola.ai/d/${SHARED_DOCUMENT_ID}?utm_source=granola-app&utm_medium=embedded`,
            ),
        }),
      ),
    ),
  );

  it.effect("gives back nothing when a share link no longer names a document", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      expect(yield* granola.resolveShareToken(SHARE_TOKEN)).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(clientLayer({ sent: [], reply: () => redirect("https://notes.granola.ai/") })),
    ),
  );

  it.effect("names the refusal when the share page answers with a status instead", () =>
    Effect.gen(function* () {
      const granola = yield* GranolaClient;

      const exit = yield* granola.resolveShareToken(SHARE_TOKEN).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("GranolaNotFoundError");
      expect(JSON.stringify(exit)).not.toContain(SHARE_TOKEN);
    }).pipe(Effect.provide(clientLayer({ sent: [], reply: () => json({ message: "gone" }, 404) }))),
  );
});
