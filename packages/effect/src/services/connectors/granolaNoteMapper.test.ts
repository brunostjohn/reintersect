import type { GranolaNoteInput, GranolaTranscriptSegmentInput } from "./granolaNoteMapper";
import { describe, expect, it } from "vitest";
import { appUrl } from "#utils/appUrl";
import { mapGranolaNote } from "./granolaNoteMapper";

const decisionLink = `${appUrl}/circles/product/conversation/post-1`;

const note: GranolaNoteInput = {
  id: "note_1",
  title: "Weekly platform sync",
  owner: { name: "Bruno St John", email: "bruno@reintersect.com" },
  attendees: [
    { name: "Bruno St John", email: "Bruno@Reintersect.com" },
    { name: "Fabia", email: "fabia@reintersect.com" },
  ],
  calendar_event: { event_title: "Platform sync" },
  folder_membership: [{ id: "fol_1" }, { id: "fol_2" }],
  summary_text: "Plain text summary.",
  summary_markdown: "## Decisions\nShip the connector memories behind the extras flag.",
  created_at: "2026-09-17T10:00:00.000Z",
  updated_at: "2026-09-17T10:40:00.000Z",
  web_url: "https://notes.granola.ai/d/note_custom",
};

const transcript: ReadonlyArray<GranolaTranscriptSegmentInput> = [
  {
    speaker: { source: "microphone", attribution: "Bruno St John" },
    text: "We ship on Friday.",
    start_time: "2026-09-17T10:00:12.000Z",
  },
  {
    speaker: { source: "microphone", attribution: "Bruno St John" },
    text: "Behind the extras flag.",
    start_time: "2026-09-17T10:00:15.000Z",
  },
  {
    speaker: { source: "speaker", attribution: "Fabia" },
    text: "I will take the dashboard.",
    start_time: "2026-09-17T10:00:19.000Z",
  },
  {
    speaker: { source: "speaker" },
    text: "Anything else?",
    start_time: "2026-09-17T10:00:23.000Z",
  },
];

const mapped = mapGranolaNote({
  note,
  transcript,
  eventId: "evt_1",
  eventType: "note.generated",
});

describe("mapGranolaNote", () => {
  it("names the meeting, its note and the day it was created", () => {
    expect(mapped.provider).toBe("granola");
    expect(mapped.externalRef).toBe("granola:meeting:note_1:2026-09-17");
    expect(mapped.eventId).toBe("evt_1");
    expect(mapped.title).toBe("Weekly platform sync");
    expect(mapped.body).toBe("## Decisions\nShip the connector memories behind the extras flag.");
    expect(mapped.url).toBe("https://notes.granola.ai/d/note_custom");
    expect(mapped.author).toStrictEqual({ name: "Bruno St John", email: "bruno@reintersect.com" });
    expect(mapped.createdAt).toBe("2026-09-17T10:00:00.000Z");
    expect(mapped.updatedAt).toBe("2026-09-17T10:40:00.000Z");
  });

  it("writes one comment per turn, dated from the note and authored by the speaker", () => {
    expect(mapped.comments).toStrictEqual([
      {
        author: { name: "Bruno St John", email: "Bruno@Reintersect.com" },
        body: "We ship on Friday. Behind the extras flag.",
        createdAt: "2026-09-17T10:00:12.000Z",
      },
      {
        author: { name: "Fabia", email: "fabia@reintersect.com" },
        body: "I will take the dashboard.",
        createdAt: "2026-09-17T10:00:19.000Z",
      },
      {
        author: { name: "speaker" },
        body: "Anything else?",
        createdAt: "2026-09-17T10:00:23.000Z",
      },
    ]);
  });

  it("carries the folders the note belongs to", () => {
    expect(mapped.granola).toStrictEqual({ noteId: note.id, folderIds: ["fol_1", "fol_2"] });
  });

  it("falls back to the calendar title, the plain summary and the Granola permalink", () => {
    const fallback = mapGranolaNote({
      note: { ...note, title: null, summary_markdown: null, web_url: null },
      transcript: [],
      eventId: "evt_2",
      eventType: "note.edited",
    });

    expect(fallback.title).toBe("Platform sync");
    expect(fallback.body).toBe("Plain text summary.");
    expect(fallback.url).toBe("https://notes.granola.ai/d/note_1");
    expect(fallback.comments).toStrictEqual([]);
  });

  it("names an untitled meeting without a summary", () => {
    const bare = mapGranolaNote({
      note: {
        ...note,
        title: null,
        calendar_event: null,
        summary_markdown: null,
        summary_text: null,
      },
      transcript: [],
      eventId: "evt_3",
      eventType: "note.access_granted",
    });

    expect(bare.title).toBe("Meeting");
    expect(bare.body).toBe("");
  });

  it("names the action after the event type", () => {
    const actionOf = (eventType: "note.generated" | "note.edited" | "note.access_granted") =>
      mapGranolaNote({ note, transcript: [], eventId: "evt_4", eventType }).action;

    expect(actionOf("note.generated")).toBe("generated");
    expect(actionOf("note.edited")).toBe("edited");
    expect(actionOf("note.access_granted")).toBe("access_granted");
  });

  it("reads Reintersect links out of the notes and the transcript", () => {
    expect(mapped.reintersectLinks).toStrictEqual([]);

    const linked = mapGranolaNote({
      note: { ...note, summary_markdown: `Follows ${decisionLink}.` },
      transcript: [
        {
          speaker: { source: "microphone", attribution: "Fabia" },
          text: `Same call as ${decisionLink}`,
          start_time: "2026-09-17T10:00:04.000Z",
        },
      ],
      eventId: "evt_5",
      eventType: "note.edited",
    });

    expect(linked.reintersectLinks).toStrictEqual([decisionLink]);
  });
});
