import type { GranolaNote } from "#services/granola/index";
import { describe, expect, it } from "vitest";
import { granolaNoteMaterial } from "./material";

const NOTE = {
  id: "not_1d3tmYTlCICgjy",
  object: "note",
  title: "Quarterly yoghurt budget review",
  owner: { name: "Oat Benson", email: "oat@granola.ai" },
  created_at: "2026-01-27T15:30:00Z",
  updated_at: "2026-01-27T16:45:00Z",
  web_url: "https://notes.granola.ai/d/f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c",
  calendar_event: null,
  attendees: [],
  folder_membership: [],
  summary_text: "The quarterly yoghurt budget review was a success.",
  summary_markdown: "## Review\n\nWe spent one hundred thousand.",
  transcript: [],
} satisfies GranolaNote;

const line = (name: string | undefined, text: string) => ({
  speaker: { source: "microphone", name, diarization_label: "Speaker 1" },
  text,
  start_time: "00:00:01",
  end_time: "00:00:04",
});

describe("granolaNoteMaterial", () => {
  it("keeps the markdown summary and a speaker-labelled transcript as separate parts", () => {
    const material = granolaNoteMaterial({
      note: NOTE,
      transcript: [line("Oat", "We spent a lot."), line(undefined, "Agreed."), line("Oat", "   ")],
    });

    expect(material.omittedKinds).toEqual([]);
    expect(material.canonicalLink).toEqual({
      provider: "Granola",
      externalRef: `granola:note:${NOTE.id}`,
      url: `https://notes.granola.ai/d/${NOTE.id}`,
    });
    expect(material.parts.map((part) => part.partId)).toEqual(["summary", "transcript"]);
    expect(material.parts[0]).toMatchObject({
      kind: "summary",
      author: "Oat Benson",
      url: NOTE.web_url,
      text: NOTE.summary_markdown,
    });
    expect(material.parts[1]?.text).toBe("Oat: We spent a lot.\nSpeaker 1: Agreed.");
  });

  it("falls back to the plain summary and omits an empty transcript", () => {
    const material = granolaNoteMaterial({
      note: { ...NOTE, summary_markdown: null },
      transcript: [],
    });

    expect(material.parts.map((part) => part.partId)).toEqual(["summary"]);
    expect(material.parts[0]?.text).toBe(NOTE.summary_text);
  });

  it("yields no parts for a note without any text", () => {
    const material = granolaNoteMaterial({
      note: { ...NOTE, summary_markdown: null, summary_text: "  " },
      transcript: [],
    });

    expect(material.parts).toEqual([]);
    expect(material.omittedKinds).toEqual([]);
  });
});
