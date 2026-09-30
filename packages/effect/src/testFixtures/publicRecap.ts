import type { PublicRecapChrome } from "#types/publicRecap";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";

export const PUBLIC_RECAP_CHROME_FIXTURE: PublicRecapChrome = {
  call: {
    title: "Pricing review",
    workspaceName: "Acme",
    workspaceLogo: null,
    workspaceLogoTransformedAt: null,
    startedAt: Date.parse("2026-09-23T10:00:00.000Z"),
    endedAt: Date.parse("2026-09-23T10:10:00.000Z"),
    durationSeconds: 600,
    degraded: false,
    degradedGapMinutes: null,
  },
  participants: [
    {
      id: "participant-ada",
      name: "Ada Lovelace",
      kind: "member",
      image: null,
      imageTransformedAt: null,
      joined: true,
      handle: "m1",
    },
  ],
  summary: {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: "Pricing page ships Thursday",
    overview: { text: "The team agreed the pricing page ships on Thursday.", cites: ["s0"] },
    purposes: ["decide"],
    counterpart: null,
    nextSteps: [],
    topics: [
      {
        title: "Pricing page",
        purpose: "decide",
        items: [{ _tag: "agreement", text: "Ship the pricing page on Thursday.", cites: ["s0"] }],
      },
    ],
  },
};
