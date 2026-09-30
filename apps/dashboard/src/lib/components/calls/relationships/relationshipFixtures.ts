import type { CallRelationship, CallRelationships } from "./types";

const RECAP = "/circles/sales/conversation/post-northwind/call";

export const STORY_VIEWER_MEMBER_ID = "member-bruno";

export const STORY_ALEX_IDENTITY = "guest:participant-alex";

export const STORY_PRIYA_IDENTITY = "guest:participant-priya";

export const NORTHWIND: CallRelationship = {
  key: "northwind",
  name: "Northwind",
  callCount: 2,
  lastCall: {
    callId: "call-northwind-pricing",
    title: "Northwind pricing",
    at: Date.UTC(2026, 8, 22, 14),
    permalink: `${RECAP}/call-northwind-pricing/summary?source=citation`,
  },
  theirPromises: [
    {
      memoryId: "mem-dpa",
      text: "Northwind will send the signed DPA",
      due: "2026-10-06",
      overdue: false,
    },
  ],
  ourPromises: [
    {
      memoryId: "mem-pilot",
      text: "Bruno: Send Northwind the pilot scope",
      due: "2026-10-02",
      overdue: false,
    },
  ],
  contacts: [
    {
      email: "alex@northwind.example",
      name: "Alex Kim",
      lastCall: {
        callId: "call-northwind-intro",
        title: "Northwind intro",
        at: Date.UTC(2026, 8, 2, 12),
        permalink: `${RECAP}/call-northwind-intro/summary?source=citation`,
      },
      members: [
        { memberId: "member-grace", name: "Grace Liu", callCount: 3 },
        { memberId: STORY_VIEWER_MEMBER_ID, name: "Bruno St John", callCount: 1 },
      ],
    },
  ],
};

export const NORTHWIND_OVERDUE: CallRelationship = {
  ...NORTHWIND,
  theirPromises: [
    {
      memoryId: "mem-soc2",
      text: "Alex will send the SOC 2 Type II report",
      due: "2026-09-20",
      overdue: true,
    },
    ...NORTHWIND.theirPromises,
  ],
};

export const NORTHWIND_HISTORY_ONLY: CallRelationship = {
  ...NORTHWIND,
  theirPromises: [],
  ourPromises: [],
};

export const STORY_CALL_RELATIONSHIPS: CallRelationships = {
  relationships: [NORTHWIND_OVERDUE],
  guests: [{ identity: STORY_ALEX_IDENTITY, email: "alex@northwind.example" }],
};

export const STORY_NO_RELATIONSHIPS: CallRelationships = { relationships: [], guests: [] };
