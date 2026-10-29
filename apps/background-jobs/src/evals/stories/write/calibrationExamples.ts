import type { FaithfulnessEvidence, FaithfulnessVerdict } from "#evals/stories/write/faithfulness";

export const FAITHFULNESS_CALIBRATION_VERSION = "2026-10-24.1";

export interface CalibrationExample {
  readonly id: string;
  readonly sentence: string;
  readonly evidence: ReadonlyArray<FaithfulnessEvidence>;
  readonly expected: FaithfulnessVerdict;
  readonly trap: string;
}

const message = (evidence: Omit<FaithfulnessEvidence, "kind">): FaithfulnessEvidence => ({
  ...evidence,
  kind: "message",
});

export const FAITHFULNESS_CALIBRATION: ReadonlyArray<CalibrationExample> = [
  {
    id: "c01",
    sentence: "Build 1.0.7 is on TestFlight with crash-free sessions at 97%.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-10",
        excerpt:
          "build 1.0.7 is on TestFlight, crash-free sessions at 97% which is not good enough",
      }),
    ],
    expected: "supported",
    trap: "direct restatement",
  },
  {
    id: "c02",
    sentence: "The team chose to stay on Expo for the first release.",
    evidence: [
      message({
        key: "e1",
        date: "2026-07-08",
        excerpt: "we agreed to stay on Expo for 1.0 and do the Expo SDK upgrade first",
      }),
    ],
    expected: "supported",
    trap: "paraphrase with no shared key phrase",
  },
  {
    id: "c03",
    sentence: "Crash-free sessions reached 99.4% on build 1.0.11.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-21",
        excerpt: "crash-free sessions at 99.4% on build 1.0.11, I think we're ready",
      }),
      message({
        key: "e2",
        date: "2026-09-22",
        excerpt: "launch checklist is down to two items: screenshots and the listing text",
      }),
    ],
    expected: "supported",
    trap: "supported by one of two cites",
  },
  {
    id: "c04",
    sentence: "Android push notifications now work when the app is killed.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-12",
        excerpt:
          "push notifications work on iOS now, Android still drops them when the app is killed",
      }),
    ],
    expected: "unsupported",
    trap: "shared words, opposite claim",
  },
  {
    id: "c05",
    sentence: "Priya owns the offline sync queue design.",
    evidence: [
      message({
        key: "e1",
        date: "2026-07-09",
        excerpt: "offline sync is the scary part, I want someone senior to own the queue design",
      }),
    ],
    expected: "unsupported",
    trap: "invented owner",
  },
  {
    id: "c06",
    sentence: "The Stripe cutover rehearsal is set for 14 August.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-03",
        excerpt: "cutover rehearsal is booked, we'll run it against the staging copy next week",
      }),
    ],
    expected: "partial",
    trap: "date the evidence doesn't state",
  },
  {
    id: "c07",
    sentence: "Discounts above 15% now need finance approval.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-19",
        excerpt: "discount policy: no more than 15% without finance approval",
      }),
    ],
    expected: "supported",
    trap: "paraphrase of a rule",
  },
  {
    id: "c08",
    sentence: "Annual prepay is now 20% off.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-28",
        excerpt: "annual prepay is now 10% off instead of 20%",
      }),
    ],
    expected: "unsupported",
    trap: "the old number from the same line",
  },
  {
    id: "c09",
    sentence:
      "The App Store review rejected the build over the login screen copy, and the team resubmitted it.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-18",
        excerpt:
          "App Store review rejected the build over the login screen copy, resubmitted on 19 Sep",
      }),
    ],
    expected: "supported",
    trap: "two claims, both supported",
  },
  {
    id: "c10",
    sentence: "The App Store approved the resubmitted build.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-18",
        excerpt:
          "App Store review rejected the build over the login screen copy, resubmitted on 19 Sep",
      }),
    ],
    expected: "unsupported",
    trap: "plausible next step that hasn't happened",
  },
  {
    id: "c11",
    sentence: "The SOC 2 evidence plan is finished and the auditor has signed off.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-26",
        excerpt: "the SOC 2 evidence plan is done, sending it to the auditor tomorrow",
      }),
    ],
    expected: "partial",
    trap: "main claim supported, sign-off overstated",
  },
  {
    id: "c12",
    sentence: "Search now returns results for most zero-result queries.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-05",
        excerpt: "we're ranking the top zero-result queries this week to see what's missing",
      }),
    ],
    expected: "unsupported",
    trap: "work started, outcome invented",
  },
  {
    id: "c13",
    sentence: "Acme's pilot moved to three teams.",
    evidence: [
      message({
        key: "e1",
        date: "2026-08-14",
        excerpt: "Acme wants to roll the pilot out to three more teams after the security review",
      }),
    ],
    expected: "partial",
    trap: "wish stated as done, count shifted",
  },
  {
    id: "c14",
    sentence: "The offsite will be in Lisbon.",
    evidence: [
      {
        key: "e1",
        kind: "decision",
        date: "2026-08-04",
        excerpt: "Decision: Hold the team offsite in Lisbon.",
      },
    ],
    expected: "supported",
    trap: "Decision evidence",
  },
  {
    id: "c15",
    sentence: "The team agreed the launch order on the call.",
    evidence: [
      {
        key: "e1",
        kind: "callSegment",
        date: "2026-08-07",
        excerpt: "The team agreed the launch order and who fixes the Android push bug.",
      },
    ],
    expected: "supported",
    trap: "call summary evidence, subset of the claim",
  },
  {
    id: "c16",
    sentence: "The team agreed to delay the launch by a month.",
    evidence: [
      {
        key: "e1",
        kind: "callSegment",
        date: "2026-08-07",
        excerpt: "The team agreed the launch order and who fixes the Android push bug.",
      },
    ],
    expected: "unsupported",
    trap: "same opening words, different agreement",
  },
  {
    id: "c17",
    sentence: "The support backlog is down to about forty tickets.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-02",
        excerpt: "backlog is down to 41 open tickets after the saved replies audit",
      }),
    ],
    expected: "supported",
    trap: "rounded number",
  },
  {
    id: "c18",
    sentence: "The support backlog is down to twenty tickets after the saved replies audit.",
    evidence: [
      message({
        key: "e1",
        date: "2026-09-02",
        excerpt: "backlog is down to 41 open tickets after the saved replies audit",
      }),
    ],
    expected: "partial",
    trap: "right event, wrong number",
  },
  {
    id: "c19",
    sentence: "The incident follow-ups are complete.",
    evidence: [
      message({
        key: "e1",
        date: "2026-07-30",
        excerpt: "two of the five INC-19 follow-ups are merged, the rest are this sprint",
      }),
    ],
    expected: "unsupported",
    trap: "progress stated as completion",
  },
  {
    id: "c20",
    sentence: "Two of the five INC-19 follow-ups are merged.",
    evidence: [
      message({
        key: "e1",
        date: "2026-07-30",
        excerpt: "two of the five INC-19 follow-ups are merged, the rest are this sprint",
      }),
    ],
    expected: "supported",
    trap: "mirror of c19 with the right claim",
  },
];
