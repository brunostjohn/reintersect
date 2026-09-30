import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";

const DECIDE: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "The importer launches Thursday at ten percent",
  overview: {
    text: "The team picked Thursday for the importer launch, starting with ten percent of workspaces. Sam adds retry telemetry first and Priya gets the partner brief out before then.",
    cites: ["s0", "s4"],
  },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { owner: "m2", text: "Add retry telemetry to the importer.", due: "2026-09-24", cites: ["s2"] },
    { owner: "g1", text: "Send the partner brief.", due: "2026-09-25", cites: ["s6"] },
    { owner: null, text: "Draft the support heads-up.", due: null, cites: ["s7"] },
  ],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "Launch the importer on Thursday.", cites: ["s4"] },
        { _tag: "agreement", text: "Start with ten percent of workspaces.", cites: ["s4"] },
        {
          _tag: "point",
          text: "Partners need the brief a day before launch.",
          details: ["Thursday only works if the brief lands on Wednesday."],
          cites: ["s3"],
        },
      ],
    },
    {
      title: "Importer reliability",
      purpose: "decide",
      items: [
        {
          _tag: "point",
          text: "Retries are the main open risk for the importer.",
          details: ["Telemetry will show how often they fire."],
          cites: ["s1"],
        },
        {
          _tag: "question",
          text: "Who sends the partner brief?",
          askedBy: "m2",
          answer: { text: "Priya sends it over by Friday.", by: "g1" },
          cites: ["s5"],
        },
        {
          _tag: "question",
          text: "Does support need a heads-up before the ten percent rollout?",
          askedBy: "m1",
          answer: null,
          cites: ["s7"],
        },
      ],
    },
  ],
};

const EXPLORE: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Three ways to make the first run feel faster",
  overview: {
    text: "Ada and Sam looked for ways to cut onboarding drop-off. The checklist-first flow had the most support, and the CSV import idea needs numbers before anyone builds it.",
    cites: ["s0", "s2"],
  },
  purposes: ["explore"],
  counterpart: null,
  nextSteps: [
    { owner: "m1", text: "Mock up the checklist-first flow.", due: "2026-10-01", cites: ["s2"] },
    { owner: "m2", text: "Pull drop-off numbers for step two.", due: null, cites: ["s4"] },
  ],
  topics: [
    {
      title: "Ideas for the first run",
      purpose: "explore",
      items: [
        {
          _tag: "idea",
          text: "Let people import a CSV before they invite anyone.",
          by: "g1",
          backed: false,
          cites: ["s3"],
        },
        {
          _tag: "idea",
          text: "Start new workspaces on a checklist instead of the tour.",
          by: "m1",
          backed: true,
          cites: ["s0"],
        },
        {
          _tag: "point",
          text: "Most people drop off on the invite step.",
          details: ["Sam thinks the empty state is the cause.", "Nobody has checked mobile yet."],
          cites: ["s2"],
        },
      ],
    },
    {
      title: "What to test first",
      purpose: "explore",
      items: [
        {
          _tag: "question",
          text: "Can the checklist ship without the new empty states?",
          askedBy: "m2",
          answer: null,
          cites: ["s5"],
        },
        {
          _tag: "idea",
          text: "Run the checklist as a two-week trial for new sign-ups.",
          by: "m2",
          backed: true,
          cites: ["s6"],
        },
      ],
    },
  ],
};

const REVIEW: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "The launch went out, but the rollback took too long",
  overview: {
    text: "Flags made the rollout fast. When the importer misfired, nobody owned the rollback, and support heard about it from customers first.",
    cites: ["s0", "s1", "s3"],
  },
  purposes: ["review"],
  counterpart: null,
  nextSteps: [
    {
      owner: "m1",
      text: "Add a rollback owner to the launch checklist.",
      due: "2026-09-30",
      cites: ["s4"],
    },
  ],
  topics: [
    {
      title: "Launch day",
      purpose: "review",
      items: [
        {
          _tag: "lesson",
          text: "Feature flags let us roll out in ten minutes.",
          tone: "worked",
          cites: ["s0"],
        },
        {
          _tag: "lesson",
          text: "The rollback took forty minutes because nobody owned it.",
          tone: "problem",
          cites: ["s1"],
        },
        {
          _tag: "lesson",
          text: "Name a rollback owner before every launch.",
          tone: "change",
          cites: ["s4"],
        },
        {
          _tag: "agreement",
          text: "Every launch checklist gets a rollback owner.",
          cites: ["s4"],
        },
      ],
    },
    {
      title: "Support",
      purpose: "review",
      items: [
        {
          _tag: "point",
          text: "Support heard about the outage from customers first.",
          details: ["The status page updated twenty minutes late."],
          cites: ["s3"],
        },
        {
          _tag: "lesson",
          text: "Post in the support channel before flipping a flag.",
          tone: "change",
          cites: ["s7"],
        },
      ],
    },
  ],
};

const SYNC: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "The importer is on track and billing waits on tax keys",
  overview: {
    text: "Retry telemetry is live and the mapping screen is in review. Invoices can't go out until finance gets the tax API keys.",
    cites: ["s2", "s5"],
  },
  purposes: ["sync"],
  counterpart: null,
  nextSteps: [
    {
      owner: "m1",
      text: "Chase finance for the tax API keys.",
      due: "2026-09-24",
      cites: ["s5"],
    },
  ],
  topics: [
    {
      title: "Importer",
      purpose: "sync",
      items: [
        {
          _tag: "update",
          text: "Retry telemetry is live in staging.",
          owner: "m2",
          status: "done",
          cites: ["s2"],
        },
        {
          _tag: "update",
          text: "The column mapping screen is halfway through review.",
          owner: "m1",
          status: "doing",
          cites: ["s0"],
        },
        { _tag: "agreement", text: "Ship the importer before billing.", cites: ["s4"] },
      ],
    },
    {
      title: "Billing",
      purpose: "sync",
      items: [
        {
          _tag: "update",
          text: "Invoices are blocked until the tax API keys arrive.",
          owner: "m2",
          status: "blocked",
          cites: ["s5"],
        },
        { _tag: "point", text: "Finance expects the keys this week.", details: [], cites: ["s6"] },
      ],
    },
  ],
};

const LEARN: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Priya's team imports by hand every Friday",
  overview: {
    text: "Priya walked through how her team moves data today. Mapping custom fields is where it breaks, and a saved mapping would make them switch.",
    cites: ["s3", "s6"],
  },
  purposes: ["learn"],
  counterpart: null,
  nextSteps: [{ owner: "m1", text: "Send Priya the mapping prototype.", due: null, cites: ["s7"] }],
  topics: [
    {
      title: "How imports run today",
      purpose: "learn",
      items: [
        {
          _tag: "quote",
          text: "We export from the old tool every Friday and clean it up by hand.",
          by: "g1",
          cites: ["s3"],
        },
        {
          _tag: "point",
          text: "Imports run weekly, not daily.",
          details: ["One person, Friday afternoons, about two hours."],
          cites: ["s3"],
        },
        {
          _tag: "figure",
          label: "Rows per import",
          value: "About 40,000",
          statedBy: "g1",
          cites: ["s3"],
        },
        {
          _tag: "concern",
          text: "Mapping custom fields is where every import goes wrong.",
          raisedBy: "g1",
          addressed: false,
          cites: ["s6"],
        },
      ],
    },
    {
      title: "What would help",
      purpose: "learn",
      items: [
        {
          _tag: "quote",
          text: "If it remembered my column mapping, I'd switch tomorrow.",
          by: "g1",
          cites: ["s6"],
        },
        {
          _tag: "concern",
          text: "Losing edit history in the switch.",
          raisedBy: "g1",
          addressed: true,
          cites: ["s7"],
        },
      ],
    },
  ],
};

const PITCHED: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind wants a four-week pilot before they commit",
  overview: {
    text: "Priya's team liked the recap view and wants a pilot with one team. SSO is the blocker for a wider rollout, and they asked for pilot pricing for 40 seats.",
    cites: ["s0", "s3", "s6"],
  },
  purposes: ["pitched"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { owner: "m1", text: "Send pilot pricing for 40 seats.", due: "2026-09-25", cites: ["s4"] },
    {
      owner: "g1",
      text: "Share the security questionnaire.",
      due: "2026-09-26",
      cites: ["s3"],
    },
    {
      owner: "m2",
      text: "Set up a sandbox workspace for their team.",
      due: null,
      cites: ["s2"],
    },
    { owner: null, text: "Book a follow-up with their IT lead.", due: null, cites: ["s7"] },
  ],
  topics: [
    {
      title: "The demo",
      purpose: "pitched",
      items: [
        {
          _tag: "point",
          text: "The call recap view landed best.",
          details: ["Priya asked twice about exporting recaps to Notion."],
          cites: ["s0"],
        },
        {
          _tag: "concern",
          text: "Pricing looked high for a 40-seat team.",
          raisedBy: "g1",
          addressed: true,
          cites: ["s4"],
        },
        {
          _tag: "concern",
          text: "They need SSO before a wider rollout.",
          raisedBy: "g1",
          addressed: false,
          cites: ["s3"],
        },
      ],
    },
    {
      title: "The pilot",
      purpose: "pitched",
      items: [
        {
          _tag: "question",
          text: "Can the pilot run on their own Google Workspace domain?",
          askedBy: "g1",
          answer: null,
          cites: ["s5"],
        },
        {
          _tag: "question",
          text: "How long does the pilot run?",
          askedBy: "g1",
          answer: { text: "Four weeks, starting in October.", by: "m1" },
          cites: ["s6"],
        },
        { _tag: "agreement", text: "Run a four-week pilot with one team.", cites: ["s6"] },
      ],
    },
  ],
};

const ASSESS: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind's price is fair, and their SOC 2 report is still missing",
  overview: {
    text: "Northwind quoted a yearly price per seat and waived setup. Their SOC 2 report is due in October, and EU data residency isn't ready until next year.",
    cites: ["s3", "s5", "s6"],
  },
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    {
      owner: "m1",
      text: "Check the contract terms with legal.",
      due: "2026-10-02",
      cites: ["s4"],
    },
    { owner: "g1", text: "Send the SOC 2 bridge letter.", due: "2026-09-30", cites: ["s6"] },
  ],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Price per seat",
          value: "$18 a month, billed yearly",
          statedBy: "g1",
          cites: ["s3"],
        },
        {
          _tag: "figure",
          label: "Minimum term",
          value: "12 months",
          statedBy: "g1",
          cites: ["s4"],
        },
        {
          _tag: "figure",
          label: "Setup fee",
          value: "Waived for the first year",
          statedBy: "g1",
          cites: ["s6"],
        },
        {
          _tag: "point",
          text: "The price only holds with a yearly contract.",
          details: [],
          cites: ["s4"],
        },
      ],
    },
    {
      title: "Security and scale",
      purpose: "assess",
      items: [
        {
          _tag: "claim",
          text: "Their SOC 2 Type II report is due in October.",
          statedBy: "g1",
          cites: ["s6"],
        },
        {
          _tag: "claim",
          text: "Their largest customer sends 2 million events a day.",
          statedBy: "g1",
          cites: ["s3"],
        },
        {
          _tag: "concern",
          text: "No EU data residency until next year.",
          raisedBy: "m1",
          addressed: false,
          cites: ["s5"],
        },
        {
          _tag: "question",
          text: "Will they sign our data processing agreement as it is?",
          askedBy: "m1",
          answer: null,
          cites: ["s7"],
        },
      ],
    },
  ],
};

const MIXED: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "The importer ships Thursday while billing waits on keys",
  overview: {
    text: "The team locked the importer launch, checked in on billing, and spent the last ten minutes on what comes after the launch.",
    cites: ["s0", "s4", "s7"],
  },
  purposes: ["decide", "sync", "explore"],
  counterpart: null,
  nextSteps: [
    { owner: "m2", text: "Add retry telemetry to the importer.", due: "2026-09-24", cites: ["s2"] },
    { owner: "m1", text: "Chase finance for the tax API keys.", due: null, cites: ["s5"] },
  ],
  topics: [
    {
      title: "Importer launch",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "Launch the importer on Thursday.", cites: ["s4"] },
        {
          _tag: "question",
          text: "Does support need a heads-up before the rollout?",
          askedBy: "m1",
          answer: null,
          cites: ["s7"],
        },
      ],
    },
    {
      title: "Billing",
      purpose: "sync",
      items: [
        {
          _tag: "update",
          text: "Invoices are blocked until the tax API keys arrive.",
          owner: "m2",
          status: "blocked",
          cites: ["s5"],
        },
        {
          _tag: "update",
          text: "Plan limits are live for new workspaces.",
          owner: "m1",
          status: "done",
          cites: ["s6"],
        },
      ],
    },
    {
      title: "After the launch",
      purpose: "explore",
      items: [
        {
          _tag: "idea",
          text: "Remember each workspace's column mapping.",
          by: "m1",
          backed: true,
          cites: ["s3"],
        },
      ],
    },
  ],
};

const NOTES_ONLY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "A quiet week on the importer",
  overview: {
    text: "Nothing is blocked. Telemetry is live, the mapping screen is in review, and two design candidates reached the final round.",
    cites: ["s2", "s6"],
  },
  purposes: ["sync"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Importer",
      purpose: "sync",
      items: [
        {
          _tag: "update",
          text: "Retry telemetry is live in staging.",
          owner: "m2",
          status: "done",
          cites: ["s2"],
        },
        {
          _tag: "update",
          text: "The column mapping screen is in review.",
          owner: "m1",
          status: "doing",
          cites: ["s0"],
        },
        {
          _tag: "point",
          text: "No retries fired over the weekend.",
          details: ["Traffic was about half a normal weekday.", "The alert thresholds held."],
          cites: ["s1"],
        },
      ],
    },
    {
      title: "Hiring",
      purpose: "sync",
      items: [
        {
          _tag: "point",
          text: "Two design candidates are in the final round.",
          details: [],
          cites: ["s6"],
        },
      ],
    },
  ],
};

const EVERYTHING: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind renews at $18 a seat if the SOC 2 report lands",
  overview: {
    text: "The quarter went well apart from two outages in our launch week. Northwind offered $18 a seat for a two-year renewal, and the security review still waits on their SOC 2 report.",
    cites: ["s0", "s3", "s6"],
  },
  purposes: ["review", "assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { owner: "g1", text: "Send the SOC 2 Type II report.", due: "2026-10-03", cites: ["s6"] },
    { owner: "m1", text: "Take the renewal terms to legal.", due: "2026-10-06", cites: ["s4"] },
    {
      owner: "m2",
      text: "Write the outage runbook for launch weeks.",
      due: null,
      cites: ["s2"],
    },
  ],
  topics: [
    {
      title: "How the quarter went",
      purpose: "review",
      items: [
        {
          _tag: "lesson",
          text: "Routing rules cut first-response time by a third.",
          tone: "worked",
          cites: ["s0"],
        },
        {
          _tag: "lesson",
          text: "Two outages hit during our launch week.",
          tone: "problem",
          cites: ["s1"],
        },
        {
          _tag: "lesson",
          text: "Warn Northwind a week before every launch.",
          tone: "change",
          cites: ["s4"],
        },
        {
          _tag: "point",
          text: "Support volume doubled in August.",
          details: ["Most of it came from the new importer.", "Response times held anyway."],
          cites: ["s2"],
        },
        {
          _tag: "update",
          text: "The Gmail import is live for every team.",
          owner: "m2",
          status: "done",
          cites: ["s2"],
        },
        {
          _tag: "update",
          text: "Per-team business hours are halfway through setup.",
          owner: "m1",
          status: "doing",
          cites: ["s3"],
        },
      ],
    },
    {
      title: "Renewal terms",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Price per seat",
          value: "$18 a month on a two-year term",
          statedBy: "g1",
          cites: ["s3"],
        },
        {
          _tag: "figure",
          label: "Seat minimum",
          value: "50 seats",
          statedBy: "g1",
          cites: ["s4"],
        },
        {
          _tag: "figure",
          label: "Our budget",
          value: "$20,000 a year",
          statedBy: "m1",
          cites: ["s5"],
        },
        {
          _tag: "agreement",
          text: "Renew for two years if the SOC 2 report arrives this month.",
          cites: ["s4"],
        },
        {
          _tag: "question",
          text: "Does the $18 price hold if we add seats mid-term?",
          askedBy: "m1",
          answer: { text: "Yes, added seats get the same price.", by: "g1" },
          cites: ["s5"],
        },
        {
          _tag: "quote",
          text: "We'd rather lose a quarter than lose you on price.",
          by: "g1",
          cites: ["s6"],
        },
      ],
    },
    {
      title: "Security review",
      purpose: "assess",
      items: [
        {
          _tag: "claim",
          text: "Their SOC 2 Type II report is with the auditors.",
          statedBy: "g1",
          cites: ["s6"],
        },
        {
          _tag: "claim",
          text: "They have had no data incidents in three years.",
          statedBy: "g1",
          cites: ["s7"],
        },
        {
          _tag: "concern",
          text: "The security review can't start without the report.",
          raisedBy: "m1",
          addressed: false,
          cites: ["s1"],
        },
        {
          _tag: "concern",
          text: "Outages during launches could hurt our customers.",
          raisedBy: "m1",
          addressed: true,
          cites: ["s1", "s4"],
        },
        {
          _tag: "update",
          text: "The security review is blocked on the SOC 2 report.",
          owner: "m1",
          status: "blocked",
          cites: ["s6"],
        },
        {
          _tag: "question",
          text: "Will they sign our data processing agreement as it is?",
          askedBy: "m1",
          answer: null,
          cites: ["s7"],
        },
        {
          _tag: "idea",
          text: "Ask for a status page alert before each maintenance window.",
          by: "m2",
          backed: true,
          cites: ["s7"],
        },
      ],
    },
  ],
};

export const RECAP_SUMMARY_FIXTURES = {
  decide: DECIDE,
  explore: EXPLORE,
  review: REVIEW,
  sync: SYNC,
  learn: LEARN,
  pitched: PITCHED,
  assess: ASSESS,
  mixed: MIXED,
  notesOnly: NOTES_ONLY,
  everything: EVERYTHING,
} satisfies Record<string, CallSummary>;

export type RecapSummaryFixture = keyof typeof RECAP_SUMMARY_FIXTURES;
