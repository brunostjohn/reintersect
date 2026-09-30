import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { parseCalendarReply } from "#reply";

const reply = (lines: readonly string[]) =>
  ["BEGIN:VCALENDAR", ...lines, "END:VCALENDAR"].join("\r\n");

const event = (attendees: readonly string[]) =>
  reply([
    "METHOD:REPLY",
    "BEGIN:VEVENT",
    "UID:cmcall789@reintersect.com",
    ...attendees,
    "END:VEVENT",
  ]);

describe("parseCalendarReply", () => {
  it("reads a tentative answer with quoted parameters holding separators", () => {
    const parsed = parseCalendarReply({
      ics: event(['ATTENDEE;CN="Rivera; Sam: PM";PARTSTAT=tentative:MAILTO:Sam@Example.com']),
      sender: Option.none(),
    });

    expect(parsed).toStrictEqual(
      Option.some({
        uid: "cmcall789@reintersect.com",
        email: "sam@example.com",
        partstat: "TENTATIVE",
      }),
    );
  });

  it("prefers the attendee who sent the reply", () => {
    const parsed = parseCalendarReply({
      ics: event([
        "ATTENDEE;PARTSTAT=ACCEPTED:mailto:first@example.com",
        "ATTENDEE;PARTSTAT=DECLINED:mailto:second@example.com",
      ]),
      sender: Option.some("Second@Example.com"),
    });

    expect(Option.map(parsed, ({ email, partstat }) => ({ email, partstat }))).toStrictEqual(
      Option.some({ email: "second@example.com", partstat: "DECLINED" }),
    );
  });

  it("ignores requests, undecided answers and attendees without an address", () => {
    const request = reply([
      "METHOD:REQUEST",
      "BEGIN:VEVENT",
      "UID:cmcall789@reintersect.com",
      "ATTENDEE;PARTSTAT=ACCEPTED:mailto:sam@example.com",
      "END:VEVENT",
    ]);

    expect(parseCalendarReply({ ics: request, sender: Option.none() })).toStrictEqual(
      Option.none(),
    );
    expect(
      parseCalendarReply({
        ics: event(["ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:sam@example.com"]),
        sender: Option.none(),
      }),
    ).toStrictEqual(Option.none());
    expect(
      parseCalendarReply({
        ics: event(["ATTENDEE;PARTSTAT=ACCEPTED:urn:uuid:1234"]),
        sender: Option.none(),
      }),
    ).toStrictEqual(Option.none());
  });
});
