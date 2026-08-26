import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { NotificationKeys, TeamNotificationKeySchema } from "./notificationKeys";

describe("notification keys", () => {
  it("accepts canonical team resource keys", () => {
    expect(Schema.decodeUnknownSync(TeamNotificationKeySchema)("team::team-id")).toBe(
      NotificationKeys.team("team-id"),
    );
  });

  it("creates a canonical decision resource key", () => {
    expect(NotificationKeys.decision("decision-id")).toBe("decision::decision-id");
  });

  it("rejects removed member-scoped team keys", () => {
    expect(() =>
      Schema.decodeUnknownSync(TeamNotificationKeySchema)("team::team-id::member::member-id"),
    ).toThrow();
  });
});
