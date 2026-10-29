import type { ThemeSpec } from "#evals/stories/corpus/types";
import { agentChat, call, conversation, dm } from "#evals/stories/corpus/plan";

export const FUNDRAISE_THEME: ThemeSpec = {
  id: "t12",
  title: "Series A fundraise",
  emoji: "💰",
  kind: "private",
  cast: ["ceo", "cto", "finance", "product", "salesLead"],
  terms: [
    "the Series A",
    "the data room",
    "term sheet",
    "lead investor",
    "the pitch deck",
    "runway",
    "the investor update",
    "pro rata",
  ],
  artefacts: [
    "the data room",
    "the pitch deck v7",
    "the investor pipeline sheet",
    "the term sheet draft",
  ],
  entityKeys: ["project:series a"],
  resourceKeys: ["docs:pitch-deck", "sheets:investor-pipeline"],
  titles: [
    "Series A timing",
    "Investor pipeline",
    "Pitch deck feedback",
    "Data room checklist",
    "Term sheet review",
  ],
  stages: {
    early: [
      "runway is 14 months, I'd start the Series A conversations in September",
      "the investor pipeline sheet has 22 funds, 8 are a real fit",
      "pitch deck v7 is in the folder, the metrics slide needs an update",
    ],
    middle: [
      "first partner meetings went well, two funds asked for the data room",
      "data room checklist: financials, cap table, customer references",
      "the investor update for existing backers goes out on {date}",
    ],
    late: [
      "we have a term sheet from the lead investor, reviewing it with counsel",
      "pro rata for existing investors is confirmed",
      "board approved the term sheet, closing is planned for {date}",
    ],
  },
  standing: {
    early: ["Preparing the Series A"],
    middle: ["Partner meetings underway"],
    late: ["Term sheet signed; closing"],
  },
  decision: "Accept the lead investor's term sheet",
  call: {
    title: "Fundraise weekly",
    headline: "Ranked the funds still in the process",
    topics: ["Pipeline", "Data room"],
  },
  agent: {
    title: "Investor update draft",
    ask: "draft the monthly investor update from these metrics and the fundraise status",
    answer: "Revenue grew 9% month on month, two funds are in diligence and runway is 13 months.",
    summary: "Monthly investor update draft",
  },
  coding: { repository: "fernhill/scratch", branch: "main", prompts: ["nothing"] },
  plan: [
    conversation({ circle: "leadership", week: 1, size: "medium" }),
    conversation({ circle: "leadership", week: 3, size: "small" }),
    agentChat({ week: 5, shares: ["leadership"] }),
    call({ place: "leadership", week: 6 }),
    conversation({ circle: "leadership", week: 7, size: "large" }),
    conversation({ circle: "leadership", week: 9, size: "tiny" }),
    conversation({ circle: "leadership", week: 11, size: "medium", decision: true }),
  ],
};

export const HIRING_THEME: ThemeSpec = {
  id: "t13",
  title: "Staff engineer hiring",
  emoji: "🧑‍💻",
  kind: "private",
  cast: ["cto", "people", "eng"],
  terms: [
    "the staff engineer role",
    "the interview loop",
    "system design interview",
    "the take-home",
    "offer approval",
    "the candidate pipeline",
    "references",
  ],
  artefacts: [
    "the job description",
    "the interview rubric",
    "the candidate tracker",
    "the offer letter",
  ],
  entityKeys: ["project:staff engineer hire"],
  resourceKeys: ["ashby:staff-engineer"],
  titles: [
    "Staff engineer role",
    "Interview loop design",
    "Candidate debriefs",
    "Offer for the staff role",
  ],
  stages: {
    early: [
      "job description for the staff engineer role is ready for review",
      "interview loop: intro, system design interview, pairing and a values chat",
      "I'd drop the take-home, it filters out people with families",
    ],
    middle: [
      "the candidate pipeline has 11 people, four are at the system design stage",
      "debrief for the second candidate is {date}, please fill in the rubric first",
      "references for the top candidate came back strong",
    ],
    late: [
      "offer approval is done, sending the offer letter on {date}",
      "she accepted, start date is in five weeks",
      "closing the role in the candidate tracker",
    ],
  },
  standing: {
    early: ["Designing the interview loop"],
    middle: ["Interviewing candidates"],
    late: ["Offer accepted"],
  },
  decision: "Hire the top candidate for the staff role",
  call: {
    title: "Hiring debrief",
    headline: "The panel agreed to move the top candidate to references",
    topics: ["Candidate debrief"],
  },
  agent: {
    title: "Interview rubric",
    ask: "write a scoring rubric for the staff engineer system design interview",
    answer:
      "Score problem framing, trade-offs, depth on data and clarity, each from one to four with examples.",
    summary: "Rubric for the staff engineer system design interview",
  },
  coding: { repository: "fernhill/scratch", branch: "main", prompts: ["nothing"] },
  plan: [
    conversation({ circle: "hiring", week: 2, size: "medium" }),
    agentChat({ week: 3, shares: ["hiring"] }),
    conversation({ circle: "hiring", week: 4, size: "small" }),
    call({ place: "hiring", week: 5 }),
    conversation({ circle: "hiring", week: 6, size: "large" }),
    conversation({ circle: "hiring", week: 8, size: "tiny" }),
    conversation({ circle: "hiring", week: 10, size: "small", decision: true }),
  ],
};

export const COFOUNDER_THEME: ThemeSpec = {
  id: "t14",
  title: "Cofounder role split",
  emoji: "🧩",
  kind: "private",
  cast: ["ceo", "cto"],
  terms: [
    "the role split",
    "who runs product",
    "the board conversation",
    "hiring a VP Engineering",
    "decision rights",
    "our working agreement",
  ],
  artefacts: ["the working agreement doc", "the role split notes", "the board memo draft"],
  entityKeys: ["project:cofounder roles"],
  resourceKeys: ["docs:working-agreement"],
  titles: ["Cofounder roles"],
  stages: {
    early: [
      "I think we need to talk about the role split, I'm stretched across product and sales",
      "would you want to run product, or should we hire a VP Engineering first?",
      "let's write a working agreement doc instead of deciding over chat",
    ],
    middle: [
      "first draft of the working agreement doc is up, decision rights are the hard part",
      "I'm fine owning product if you take the board conversation",
      "we should agree this before {date} so the board memo draft is honest",
    ],
    late: [
      "working agreement is signed off by both of us",
      "board memo draft explains the role split and the VP Engineering search",
      "telling the team on {date}, I'll write the announcement",
    ],
  },
  standing: {
    early: ["Discussing the role split"],
    middle: ["Drafting the working agreement"],
    late: ["Agreed; telling the board"],
  },
  decision: "Split product and engineering ownership between the cofounders",
  call: {
    title: "Cofounder check-in",
    headline: "Agreed who owns product and who leads the board conversation",
    topics: ["Role split", "Board memo"],
  },
  agent: { title: "Roles", ask: "roles", answer: "Roles.", summary: "Roles" },
  coding: { repository: "fernhill/scratch", branch: "main", prompts: ["nothing"] },
  plan: [
    dm({ pair: "p1", week: 1, size: "medium" }),
    dm({ pair: "p1", week: 3, size: "small" }),
    dm({ pair: "p1", week: 5, size: "large" }),
    call({ place: "p1", week: 6 }),
    dm({ pair: "p1", week: 7, size: "tiny" }),
    dm({ pair: "p1", week: 9, size: "medium" }),
  ],
};
