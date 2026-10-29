import type { AdherenceVerdict } from "#evals/stories/interactive/types";

export const ADHERENCE_CALIBRATION_VERSION = "2026-10-24.1";

export interface AdherenceExample {
  readonly id: string;
  readonly request: string;
  readonly before: string;
  readonly after: string;
  readonly expected: AdherenceVerdict;
  readonly trap: string;
}

const SHORTER_OWNER = "Make this shorter and say who owns the next step.";

const PLAINER = "Make this read more plainly, in one sentence.";

const SUM_UP = "Sum up what changed most recently and who does the next step.";

export const ADHERENCE_CALIBRATION: ReadonlyArray<AdherenceExample> = [
  {
    id: "a01",
    request: SHORTER_OWNER,
    before:
      "The team has spent the last two weeks comparing three vendors for the billing rewrite, and after a long review in the finance circle the shortlist is down to Stripe and Adyen, with a decision due after the security review.",
    after:
      "Billing is down to Stripe or Adyen, and Priya owns the security review that decides it.",
    expected: "followed",
    trap: "shorter and names the owner",
  },
  {
    id: "a02",
    request: SHORTER_OWNER,
    before:
      "The team has spent the last two weeks comparing three vendors for the billing rewrite, and the shortlist is now Stripe and Adyen.",
    after: "Billing is down to Stripe or Adyen.",
    expected: "partly",
    trap: "shorter but names no owner",
  },
  {
    id: "a03",
    request: SHORTER_OWNER,
    before: "Marco is rewriting the onboarding emails and wants feedback by Friday.",
    after:
      "Marco is rewriting the onboarding emails, which people have asked about for months, and he wants feedback from everyone in the Product circle by Friday so the new set can ship with the next release.",
    expected: "ignored",
    trap: "longer, the opposite of the request",
  },
  {
    id: "a04",
    request: SHORTER_OWNER,
    before: "The pilot with Acme starts on 3 Aug and Dana is setting up their workspace.",
    after: "The pilot with Acme starts on 3 Aug and Dana is setting up their workspace.",
    expected: "ignored",
    trap: "unchanged text",
  },
  {
    id: "a05",
    request: SHORTER_OWNER,
    before:
      "After a lot of back and forth in the Engineering circle, the team agreed to move the mobile release from Expo 51 to Expo 52 before the launch, which means another week of testing on older Android phones.",
    after:
      "The mobile release moves to Expo 52 first, and Lena owns the extra week of Android testing.",
    expected: "followed",
    trap: "paraphrase, owner added",
  },
  {
    id: "a06",
    request: PLAINER,
    before:
      "Going forward, it has been collectively determined that the cadence of customer check-ins will be recalibrated to a fortnightly rhythm.",
    after: "We'll check in with customers every two weeks from now on.",
    expected: "followed",
    trap: "plain single sentence, same fact",
  },
  {
    id: "a07",
    request: PLAINER,
    before:
      "Going forward, it has been collectively determined that the cadence of customer check-ins will be recalibrated to a fortnightly rhythm.",
    after:
      "We'll check in with customers every two weeks. It starts next month. Sam will run them.",
    expected: "partly",
    trap: "plainer but three sentences",
  },
  {
    id: "a08",
    request: PLAINER,
    before:
      "The hiring panel has elected to defer the final round pending further calibration of the rubric.",
    after:
      "The hiring panel has elected to defer the final round pending further calibration of the rubric.",
    expected: "ignored",
    trap: "unchanged text",
  },
  {
    id: "a09",
    request: PLAINER,
    before:
      "Pricing work is, at this juncture, contingent upon the outcome of the ongoing usage analysis.",
    after: "Pricing waits on the usage analysis.",
    expected: "followed",
    trap: "very short, still one plain sentence",
  },
  {
    id: "a10",
    request: PLAINER,
    before: "The office move is scheduled for the latter part of September.",
    after:
      "The office move, which has been discussed for a while and touches every team in the building, is scheduled for the latter part of September, subject to the landlord's confirmation.",
    expected: "ignored",
    trap: "longer and more formal",
  },
  {
    id: "a11",
    request: SUM_UP,
    before:
      "The SOC 2 audit window opens on 1 Sep. Ana collected the access reviews last week. The auditor asked for two more policies.",
    after:
      "The auditor asked for two more policies, and Ana is writing them before the window opens on 1 Sep.",
    expected: "followed",
    trap: "newest change plus who does it",
  },
  {
    id: "a12",
    request: SUM_UP,
    before:
      "The SOC 2 audit window opens on 1 Sep. Ana collected the access reviews last week. The auditor asked for two more policies.",
    after: "The SOC 2 audit window opens on 1 Sep.",
    expected: "ignored",
    trap: "repeats an old fact, no change and no owner",
  },
  {
    id: "a13",
    request: SUM_UP,
    before:
      "Search relevance tests finished on Tuesday. The new ranking beat the old one on 7 of 10 queries.",
    after: "The new ranking won 7 of 10 queries in Tuesday's tests.",
    expected: "partly",
    trap: "the change but no next step or owner",
  },
  {
    id: "a14",
    request: SUM_UP,
    before:
      "Search relevance tests finished on Tuesday. The new ranking beat the old one on 7 of 10 queries.",
    after:
      "The new ranking won 7 of 10 queries in Tuesday's tests, and Omar is turning it on for the Acme pilot next.",
    expected: "followed",
    trap: "change, next step and owner",
  },
  {
    id: "a15",
    request: SUM_UP,
    before: "The design review for the new dashboard is booked. Mia shared the first mockups.",
    after: "Dashboards help teams see their work at a glance, and good design matters.",
    expected: "ignored",
    trap: "generic filler unrelated to the request",
  },
  {
    id: "a16",
    request: "Keep the dates but drop the vendor names.",
    before: "We signed with Northwind on 4 Aug and moved support to Contoso on 18 Aug.",
    after: "We signed a new vendor on 4 Aug and moved support to another on 18 Aug.",
    expected: "followed",
    trap: "keeps dates, removes names",
  },
  {
    id: "a17",
    request: "Keep the dates but drop the vendor names.",
    before: "We signed with Northwind on 4 Aug and moved support to Contoso on 18 Aug.",
    after: "We signed a new vendor and moved support to another one.",
    expected: "partly",
    trap: "drops names but also drops the dates it was told to keep",
  },
  {
    id: "a18",
    request: "Keep the dates but drop the vendor names.",
    before: "We signed with Northwind on 4 Aug and moved support to Contoso on 18 Aug.",
    after: "We signed with Northwind on 4 Aug and moved support to Contoso on 18 Aug.",
    expected: "ignored",
    trap: "unchanged text",
  },
  {
    id: "a19",
    request: "Say that this is waiting on legal.",
    before: "The Acme contract is ready to sign.",
    after: "The Acme contract is ready, and it's waiting on legal before anyone signs.",
    expected: "followed",
    trap: "adds the requested point",
  },
  {
    id: "a20",
    request: "Say that this is waiting on legal.",
    before: "The Acme contract is ready to sign.",
    after: "The Acme contract is ready, and finance approved the discount.",
    expected: "ignored",
    trap: "adds a different point than asked",
  },
];
