import type { CallDebriefSchema, CallDebriefSide } from "@reintersect/calls";
import type { RecapSummaryFixture } from "@reintersect/recap-svelte/fixtures";
import type {
  DebriefCallInput,
  DebriefCarriedRow,
  DebriefKeepPhase,
  DebriefMemoryInput,
  DebriefProvenanceInput,
} from "./types";
import { CALL_DEBRIEF_SCHEMA_VERSION } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { debriefSource, formatDebriefDate } from "./debriefSources";

export type EncodedDebrief = typeof CallDebriefSchema.Encoded;

interface DebriefStoryFixture {
  readonly summary: RecapSummaryFixture;
  readonly debrief: EncodedDebrief;
  readonly memories: readonly DebriefMemoryInput[];
}

interface FixtureCall extends DebriefCallInput {
  readonly at: number;
}

const NORTHWIND_INTRO: FixtureCall = {
  id: "call-northwind-sep2",
  postId: "post-northwind",
  title: "Northwind intro",
  at: Date.UTC(2026, 8, 2, 15, 0),
  startedAt: Date.UTC(2026, 8, 2, 15, 0),
  post: {
    id: "post-northwind",
    aiGeneratedTitle: "Northwind evaluation",
    team: { slug: "vendors" },
  },
};

const BILLING_SYNC: FixtureCall = {
  id: "call-billing-sep15",
  postId: "post-billing",
  title: "Billing sync",
  at: Date.UTC(2026, 8, 15, 9, 30),
  startedAt: Date.UTC(2026, 8, 15, 9, 30),
  post: { id: "post-billing", aiGeneratedTitle: "Weekly billing sync", team: { slug: "core" } },
};

const SECURITY_THREAD: DebriefProvenanceInput = {
  observedAt: Date.UTC(2026, 8, 10, 11, 0),
  decisionId: null,
  externalUrl: null,
  callSegmentSeq: null,
  callSegmentStartMs: null,
  post: NORTHWIND_INTRO.post,
};

interface CallMomentOptions {
  readonly call: FixtureCall;
  readonly seq: number;
  readonly startSeconds: number;
}

export const callMoment = ({
  call: { at, ...call },
  seq,
  startSeconds,
}: CallMomentOptions): DebriefProvenanceInput => ({
  observedAt: at,
  decisionId: null,
  externalUrl: null,
  callSegmentSeq: seq,
  callSegmentStartMs: startSeconds * 1000,
  call,
});

interface MemoryOptions {
  readonly id: string;
  readonly provenance?: DebriefProvenanceInput;
  readonly keptAt?: number | null;
}

export const debriefMemory = ({ id, provenance, keptAt = null }: MemoryOptions) => ({
  id,
  keptAt,
  createdAt: NORTHWIND_INTRO.at,
  provenance,
});

export const DEBRIEF_MEMORIES = {
  price: debriefMemory({
    id: "price22",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 14, startSeconds: 754 }),
  }),
  soc2: debriefMemory({
    id: "soc2",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 31, startSeconds: 1502 }),
  }),
  references: debriefMemory({
    id: "refs",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 40, startSeconds: 1810 }),
  }),
  questionnaire: debriefMemory({
    id: "questionnaire",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 44, startSeconds: 1935 }),
  }),
  securityThread: debriefMemory({ id: "securitythread", provenance: SECURITY_THREAD }),
  securityDecision: debriefMemory({
    id: "securitydecision",
    provenance: { ...SECURITY_THREAD, decisionId: "decision-security" },
  }),
  auditTicket: debriefMemory({
    id: "auditticket",
    provenance: {
      ...SECURITY_THREAD,
      post: undefined,
      connectorResource: {
        title: "SEC-41 Northwind SOC 2 review",
        url: "https://linear.app/acme/issue/SEC-41",
        syncedAt: Date.UTC(2026, 8, 12, 9, 0),
      },
    },
  }),
  checklist: debriefMemory({
    id: "checklist",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 22, startSeconds: 1130 }),
  }),
  ourReport: debriefMemory({
    id: "ourreport",
    provenance: callMoment({ call: NORTHWIND_INTRO, seq: 26, startSeconds: 1260 }),
  }),
  taxKeys: debriefMemory({
    id: "taxkeys",
    provenance: callMoment({ call: BILLING_SYNC, seq: 9, startSeconds: 312 }),
  }),
  runbook: debriefMemory({
    id: "runbook",
    provenance: callMoment({ call: BILLING_SYNC, seq: 17, startSeconds: 640 }),
  }),
} satisfies Record<string, DebriefMemoryInput>;

interface CarriedOptions {
  readonly memoryId: string;
  readonly side: CallDebriefSide;
  readonly text: string;
  readonly due: string | null;
  readonly overdue?: boolean;
  readonly from: FixtureCall;
}

const carried = ({ memoryId, side, text, due, overdue = false, from }: CarriedOptions) => ({
  memoryId,
  side,
  text,
  due,
  overdue,
  source: { callId: from.id, at: new Date(from.at).toISOString() },
});

const VENDOR: EncodedDebrief = {
  schemaVersion: CALL_DEBRIEF_SCHEMA_VERSION,
  lede: {
    text: "Northwind quoted $22 a seat on the Sep 2 call and $18 today. The SOC 2 report they promised for Sep 20 hasn't arrived.",
    cites: ["mem_price22", "mem_soc2", "s3"],
  },
  annotations: [
    {
      target: { _tag: "item", topic: 0, item: 0 },
      kind: "changed",
      text: "Was $22 a month on the Sep 2 call.",
      cites: ["mem_price22"],
    },
    {
      target: { _tag: "item", topic: 1, item: 0 },
      kind: "history",
      text: "On Sep 2 they said the report would be ready by Sep 20.",
      cites: ["mem_soc2", "mem_securitythread", "mem_securitydecision", "s6"],
    },
    {
      target: { _tag: "nextStep", index: 1 },
      kind: "history",
      text: "The report itself was due Sep 20. A bridge letter is their second promise on it.",
      cites: ["mem_soc2", "mem_auditticket"],
    },
  ],
  carried: [
    carried({
      memoryId: "soc2",
      side: "them",
      text: "Priya Shah (Northwind) will send the SOC 2 Type II report.",
      due: "2026-09-20",
      overdue: true,
      from: NORTHWIND_INTRO,
    }),
    carried({
      memoryId: "refs",
      side: "them",
      text: "Northwind will share two customer references in fintech.",
      due: null,
      from: NORTHWIND_INTRO,
    }),
    carried({
      memoryId: "questionnaire",
      side: "us",
      text: "Ada Lovelace: Send our security questionnaire.",
      due: null,
      from: NORTHWIND_INTRO,
    }),
  ],
};

const CARRIED_ONLY: EncodedDebrief = {
  schemaVersion: CALL_DEBRIEF_SCHEMA_VERSION,
  lede: null,
  annotations: [],
  carried: [
    carried({
      memoryId: "checklist",
      side: "them",
      text: "Priya Shah (Northwind): Send their procurement checklist.",
      due: "2026-09-24",
      overdue: true,
      from: NORTHWIND_INTRO,
    }),
    carried({
      memoryId: "ourreport",
      side: "us",
      text: "Sam Okafor: Share our SOC 2 report under NDA.",
      due: null,
      from: NORTHWIND_INTRO,
    }),
  ],
};

const CONTINUITY: EncodedDebrief = {
  schemaVersion: CALL_DEBRIEF_SCHEMA_VERSION,
  lede: {
    text: "Invoices have waited on the tax API keys since the Sep 15 sync. Finance said then that the keys would come by Sep 19.",
    cites: ["mem_taxkeys", "s5"],
  },
  annotations: [
    {
      target: { _tag: "item", topic: 1, item: 0 },
      kind: "history",
      text: "Blocked since the Sep 15 sync.",
      cites: ["mem_taxkeys"],
    },
  ],
  carried: [
    carried({
      memoryId: "runbook",
      side: "us",
      text: "Sam Okafor: Write the billing migration runbook.",
      due: "2026-09-22",
      overdue: true,
      from: BILLING_SYNC,
    }),
  ],
};

const GUESSED_VOICE: EncodedDebrief = {
  schemaVersion: CALL_DEBRIEF_SCHEMA_VERSION,
  lede: null,
  annotations: [],
  carried: [
    carried({
      memoryId: "runbook",
      side: "us",
      text: "Sam Okafor (probably): Write the billing migration runbook.",
      due: "2026-09-22",
      overdue: true,
      from: BILLING_SYNC,
    }),
    carried({
      memoryId: "taxkeys",
      side: "us",
      text: "Ada Lovelace: Chase finance for the tax API keys.",
      due: null,
      from: BILLING_SYNC,
    }),
  ],
};

export const DEBRIEF_STORY_FIXTURES = {
  vendor: {
    summary: "assess",
    debrief: VENDOR,
    memories: [
      DEBRIEF_MEMORIES.price,
      DEBRIEF_MEMORIES.soc2,
      DEBRIEF_MEMORIES.references,
      DEBRIEF_MEMORIES.questionnaire,
      DEBRIEF_MEMORIES.securityThread,
      DEBRIEF_MEMORIES.securityDecision,
      DEBRIEF_MEMORIES.auditTicket,
    ],
  },
  carriedOnly: {
    summary: "pitched",
    debrief: CARRIED_ONLY,
    memories: [DEBRIEF_MEMORIES.checklist, DEBRIEF_MEMORIES.ourReport],
  },
  continuity: {
    summary: "sync",
    debrief: CONTINUITY,
    memories: [DEBRIEF_MEMORIES.taxKeys, DEBRIEF_MEMORIES.runbook],
  },
  guessedVoice: {
    summary: "sync",
    debrief: GUESSED_VOICE,
    memories: [DEBRIEF_MEMORIES.taxKeys, DEBRIEF_MEMORIES.runbook],
  },
} satisfies Record<string, DebriefStoryFixture>;

export type DebriefStoryFixtureName = keyof typeof DEBRIEF_STORY_FIXTURES;

export const DEBRIEF_FIXTURE_COUNTERPART = "Northwind";

const KEEP_PHASES: readonly DebriefKeepPhase[] = ["idle", "sending", "done", "failed"];

export const debriefKeepStateRows = () =>
  Array.map(
    KEEP_PHASES,
    (phase): DebriefCarriedRow => ({
      memoryId: `soc2-${phase}`,
      side: "them",
      text: "Send the SOC 2 Type II report.",
      owner: "Priya Shah",
      probable: false,
      due: "2026-09-20",
      overdue: true,
      from: {
        ...debriefSource(DEBRIEF_MEMORIES.soc2),
        label: m.calls_recap_debrief_from_source({
          date: formatDebriefDate(NORTHWIND_INTRO.at),
          title: NORTHWIND_INTRO.title ?? "",
        }),
      },
      phase,
    }),
  );
