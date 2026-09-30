import type { CallRelationship } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { stagedCallSummary } from "./callStaging";
import { knownGuests } from "./knownGuests";

const NORTHWIND: CallRelationship = {
  key: "northwind",
  name: "Northwind",
  callCount: 2,
  lastCall: {
    callId: "call_2",
    title: "Northwind pricing",
    at: Date.parse("2026-09-22T14:00:00.000Z"),
    permalink: "https://app.example/circles/sales/conversation/post_2/call/call_2/summary",
  },
  theirPromises: [
    {
      memoryId: "mem_soc2",
      text: "Alex will send the SOC 2 report",
      due: "2026-09-20",
      overdue: true,
    },
    { memoryId: "mem_dpa", text: "Northwind will send the DPA", due: "2026-10-06", overdue: false },
    { memoryId: "mem_msa", text: "Northwind legal will review the MSA", due: null, overdue: false },
  ],
  ourPromises: [
    {
      memoryId: "mem_pilot",
      text: "Bruno: Send Northwind the pilot scope",
      due: null,
      overdue: false,
    },
  ],
  contacts: [
    {
      email: "alex@northwind.example",
      name: "Alex Kim",
      lastCall: {
        callId: "call_1",
        title: "Northwind intro",
        at: Date.parse("2026-09-02T15:00:00.000Z"),
        permalink: "https://app.example/circles/sales/conversation/post_1/call/call_1/summary",
      },
      members: [{ memberId: "mem_bruno", name: "Bruno St John", callCount: 1 }],
    },
  ],
};

describe("knownGuests", () => {
  it("tells the agent when the circle last spoke to a guest and what is still owed", () => {
    expect(
      knownGuests({
        relationships: [NORTHWIND],
        emails: ["alex@northwind.example", "new@elsewhere.example"],
      }),
    ).toStrictEqual([
      {
        email: "alex@northwind.example",
        company: "Northwind",
        lastCall: "2026-09-02",
        theyOwe: [
          "Alex will send the SOC 2 report (overdue, due 2026-09-20)",
          "Northwind will send the DPA (due 2026-10-06)",
        ],
        weOwe: ["Bruno: Send Northwind the pilot scope"],
      },
    ]);
  });

  it("adds a note to the staged call only when a guest is known", () => {
    const plan = {
      scheduledFor: Date.parse("2026-10-01T15:30:00.000Z"),
      guests: ["alex@northwind.example"],
      invitees: [],
    };
    const known = knownGuests({ relationships: [NORTHWIND], emails: plan.guests });
    const withKnown = stagedCallSummary({
      plan,
      durationMinutes: 30,
      title: null,
      timeZone: "UTC",
      replaced: false,
      known,
    });
    const without = stagedCallSummary({
      plan,
      durationMinutes: 30,
      title: null,
      timeZone: "UTC",
      replaced: false,
    });

    expect(withKnown.known).toStrictEqual(known);
    expect(withKnown.next).toContain("known lists guests");
    expect(without.known).toStrictEqual([]);
    expect(without.next).not.toContain("known lists guests");
  });
});
