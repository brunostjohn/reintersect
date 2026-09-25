import type { JSONContent } from "@tiptap/core";
import type { Notification } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Prisma } from "@reintersect/database/generatedClient";
import { notificationContentFields } from "./notificationContent";

const RICH_SUBJECT: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Fabia reacted" }] }],
};
const RICH_BODY: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "customEmoji", attrs: { id: "emoji-1" } }] }],
};

const NOTIFICATION: Notification = {
  subject: "Fabia reacted",
  body: ":party:",
  tags: ["posts"],
  deleteKeys: [],
  readKeys: [],
  data: {},
};

describe("notificationContentFields", () => {
  it("writes a database null for absent rich documents", () => {
    const fields = notificationContentFields(NOTIFICATION);

    expect(fields.richSubject).toBe(Prisma.DbNull);
    expect(fields.richBody).toBe(Prisma.DbNull);
  });

  it("writes a database null for explicitly null rich documents", () => {
    const fields = notificationContentFields({
      ...NOTIFICATION,
      richSubject: null,
      richBody: null,
    });

    expect(fields.richSubject).toBe(Prisma.DbNull);
    expect(fields.richBody).toBe(Prisma.DbNull);
  });

  it("passes rich documents through unchanged", () => {
    const fields = notificationContentFields({
      ...NOTIFICATION,
      richSubject: RICH_SUBJECT,
      richBody: RICH_BODY,
    });

    expect(fields.richSubject).toBe(RICH_SUBJECT);
    expect(fields.richBody).toBe(RICH_BODY);
    expect(fields).toEqual(
      expect.objectContaining({ subject: "Fabia reacted", body: ":party:", tags: ["posts"] }),
    );
  });
});
