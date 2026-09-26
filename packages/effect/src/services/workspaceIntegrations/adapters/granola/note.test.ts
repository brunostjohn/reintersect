import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Redacted } from "effect";
import { CONNECTOR_RESOURCE_DETAILS_VERSION } from "#schema/connectorResources";
import { GranolaClient, type GranolaNote } from "#services/granola/index";
import {
  getGranolaNoteSnapshot,
  granolaNoteSnapshot,
} from "#services/workspaceIntegrations/adapters/granola/note";

const API_KEY = Redacted.make("grn_workspace_key");

const NOTE_ID = "not_1d3tmYTlCICgjy";

const OWNER = { name: "Oat Benson", email: "oat@granola.ai" };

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
    },
  ],
  summary_text: "The quarterly yoghurt budget review was a success.",
  summary_markdown: "## Quarterly Yoghurt Budget Review\n\nWe spent one hundred thousand.",
  transcript: [],
} satisfies GranolaNote;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const clientLayer = (reply: (request: HttpClientRequest.HttpClientRequest) => Response) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, reply(request))),
    ),
  );

  return GranolaClient.Default.pipe(Layer.provide(http));
};

describe("granolaNoteSnapshot", () => {
  it("reads the meeting title, the summary and the folders off a note", () => {
    const snapshot = granolaNoteSnapshot(NOTE);

    expect(snapshot).toStrictEqual({
      url: "https://notes.granola.ai/d/f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c",
      title: "Quarterly yoghurt budget review",
      description: "## Quarterly Yoghurt Budget Review\n\nWe spent one hundred thousand.",
      state: null,
      authorLogin: null,
      authorName: "Oat Benson",
      authorAvatarUrl: null,
      externalCreatedAt: new Date("2026-01-27T15:30:00Z"),
      externalUpdatedAt: new Date("2026-01-27T16:45:00Z"),
      details: {
        _tag: "granola",
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        noteId: NOTE_ID,
        folderIds: ["fol_4y6LduVdwSKC27"],
        folderNames: ["Top secret recipes"],
        attendees: [{ name: "Oat Benson", email: "oat@granola.ai" }],
        calendarTitle: "Quarterly yoghurt budget review",
        startedAt: "2026-01-27T15:30:00Z",
        durationMinutes: 60,
        transcriptAvailable: false,
        documentId: "f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c",
      },
    });
  });

  it("falls back to the calendar title and the note link, never to the transcript", () => {
    const snapshot = granolaNoteSnapshot({
      ...NOTE,
      title: null,
      web_url: undefined,
      summary_markdown: null,
      summary_text: "",
      transcript: [
        {
          speaker: { source: "microphone" },
          text: "We ship the meeting memories on Friday.",
          start_time: "2026-01-27T15:30:00Z",
          end_time: "2026-01-27T15:30:05Z",
        },
      ],
    });

    expect(snapshot.title).toBe("Quarterly yoghurt budget review");
    expect(snapshot.url).toBe(`https://notes.granola.ai/d/${NOTE_ID}`);
    expect(snapshot.description).toBe("");
  });

  it("keeps the headings and the nested bullets the summary was written with", () => {
    const snapshot = granolaNoteSnapshot({
      ...NOTE,
      summary_markdown:
        "# Yoghurt\r\n\r\n## Spend\r\n\r\n- Granola    tins\r\n  - oat\t\tflavour   \r\n  - berry\r\n\r\n\r\n\r\n## Next\r\n\r\n1. Sign the order   ",
    });

    expect(snapshot.description).toBe(
      "# Yoghurt\n\n## Spend\n\n- Granola tins\n  - oat flavour\n  - berry\n\n## Next\n\n1. Sign the order",
    );
  });

  it("keeps the line breaks of a note that carries no markdown", () => {
    const snapshot = granolaNoteSnapshot({
      ...NOTE,
      summary_markdown: null,
      summary_text: "We spent one hundred thousand.\n\nOat wins on taste.",
    });

    expect(snapshot.description).toBe("We spent one hundred thousand.\n\nOat wins on taste.");
  });

  it("cuts a long summary at the last line that fits, never inside a word", () => {
    const line = `- ${"yoghurt ".repeat(12).trim()}`;
    const lines = Array.from({ length: 40 }, () => line);
    const { description } = granolaNoteSnapshot({ ...NOTE, summary_markdown: lines.join("\n") });

    expect(description.length).toBeLessThanOrEqual(2000);
    expect(description.endsWith("yoghurt")).toBe(true);
    expect(description.split("\n").every((part) => part === line)).toBe(true);
  });
});

describe("getGranolaNoteSnapshot", () => {
  it.effect("decodes the note Granola answered with", () =>
    Effect.gen(function* () {
      const snapshot = yield* getGranolaNoteSnapshot({ apiKey: API_KEY, noteId: NOTE_ID });

      expect(snapshot.title).toBe("Quarterly yoghurt budget review");
      expect(snapshot.state).toBeNull();
    }).pipe(Effect.provide(clientLayer(() => json(NOTE)))),
  );

  it.effect("carries the status of a removed note into the adapter failure", () =>
    Effect.gen(function* () {
      const failure = yield* getGranolaNoteSnapshot({ apiKey: API_KEY, noteId: NOTE_ID }).pipe(
        Effect.flip,
      );

      expect(failure._tag).toBe("IntegrationAdapterError");
      expect(failure.cause._tag).toBe("IntegrationFailedToExecuteRequestCause");
      expect(JSON.stringify(failure)).not.toContain("grn_workspace_key");
    }).pipe(Effect.provide(clientLayer(() => json({ message: "Not found" }, 404)))),
  );
});
