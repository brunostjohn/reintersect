import { describe, expect, it } from "vitest";
import { recapGuests, recapSends } from "./recapGuests";

const SENT_AT = Date.UTC(2026, 8, 29, 20, 14, 5);

interface InviteOverrides {
  readonly cancelledAt?: number;
  readonly recapSentAt?: number;
}

const invite = (id: string, { cancelledAt, recapSentAt }: InviteOverrides = {}) => ({
  id,
  email: `${id}@northwind.test`,
  cancelledAt: cancelledAt ?? null,
  recapSentAt: recapSentAt ?? null,
});

const guest = (inviteId: string, guestName: string | null, joined = true) => ({
  kind: "guest",
  inviteId,
  guestName,
  firstJoinedAt: joined ? SENT_AT : null,
});

describe("recapGuests", () => {
  it("keeps invited guests who joined, named or by email, sorted by name", () => {
    expect(
      recapGuests({
        participants: [
          guest("sam", "Sam Ortiz"),
          guest("alex", "Alex Chen"),
          guest("nameless", null),
          guest("no-show", "Noor", false),
          guest("cancelled", "Cara"),
          { kind: "member", inviteId: "member", guestName: null, firstJoinedAt: SENT_AT },
        ],
        invites: [
          invite("sam", { recapSentAt: SENT_AT }),
          invite("alex"),
          invite("nameless"),
          invite("no-show"),
          invite("cancelled", { cancelledAt: SENT_AT }),
          invite("member"),
        ],
      }),
    ).toStrictEqual([
      { inviteId: "alex", name: "Alex Chen", email: "alex@northwind.test", sentAt: null },
      {
        inviteId: "nameless",
        name: "nameless@northwind.test",
        email: "nameless@northwind.test",
        sentAt: null,
      },
      { inviteId: "sam", name: "Sam Ortiz", email: "sam@northwind.test", sentAt: SENT_AT },
    ]);
  });
});

describe("recapSends", () => {
  it("groups guests sent in the same minute into one line, oldest first", () => {
    const sent = (name: string, sentAt: number | null) => ({
      inviteId: name,
      name,
      email: `${name}@northwind.test`,
      sentAt,
    });

    expect(
      recapSends([
        sent("Alex", SENT_AT + 20_000),
        sent("Sam", SENT_AT),
        sent("Noor", null),
        sent("Cara", SENT_AT - 3_600_000),
      ]),
    ).toStrictEqual([
      expect.objectContaining({ names: ["Cara"], sentAt: SENT_AT - 3_600_000 }),
      expect.objectContaining({ names: ["Alex", "Sam"], sentAt: SENT_AT + 20_000 }),
    ]);
  });
});
