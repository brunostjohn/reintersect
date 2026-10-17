/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { PersonMessageInput } from "@/components/peopleAll/personSignals";
import { m } from "@reintersect/copy/messages";
import { dmPreviewText } from "./dmPreview";

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

const message = (kind: string, content: unknown = EMPTY_DOC): PersonMessageInput => ({
  id: `message-${kind}`,
  content,
  kind,
  createdAt: 0,
});

const textDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("dmPreviewText", () => {
  it("previews a missed call instead of an empty line", () => {
    expect(dmPreviewText(message("call"), false)).toBe(m.people_all_line_call());
  });

  it("previews the text of a message or an agent answer", () => {
    expect(dmPreviewText(message("message", textDoc("Lunch?")), false)).toBe("Lunch?");
    expect(dmPreviewText(message("agent", textDoc("Booked it")), false)).toBe("Booked it");
  });

  it("names an attachment-only message", () => {
    expect(dmPreviewText(message("message"), false)).toBe(m.people_all_line_attachment());
    expect(dmPreviewText(message("message"), true)).toBe(m.people_all_line_attachment_mine());
  });

  it("has no preview for move requests and move links", () => {
    expect(dmPreviewText(message("system"), false)).toBe("");
    expect(dmPreviewText(message("moveLink"), false)).toBe("");
  });
});
