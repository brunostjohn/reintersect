import type { BlindCase } from "#evals/structuring/settled/blind/types";

export const BLIND_OPEN_PLANS: ReadonlyArray<BlindCase> = [
  {
    id: "office-plants",
    kind: "beforeBacking",
    title: "Office plant service",
    evidence: [],
    lines: [
      {
        by: "nico",
        text: "we should get a plant service for the office, half our plants are dead",
      },
      { by: "nico", text: "like the one the dentist downstairs uses, monthly visits for €40" },
      { by: "nico", text: "ok i'm booking it unless someone screams" },
    ],
  },
  {
    id: "friday-release-notes",
    kind: "beforeBacking",
    title: "Friday release notes",
    evidence: [],
    lines: [
      {
        by: "yusuf",
        text: "let's start writing release notes for the clinic admins every friday, they keep missing changes",
      },
      { by: "yusuf", text: "i can draft the first one" },
      { by: "marcus", text: "brb grabbing lunch" },
      { by: "yusuf", text: "sounds good to me then, friday it is" },
    ],
  },
  {
    id: "sponsor-rate-raise",
    kind: "beforeBacking",
    title: "Sponsor rate",
    evidence: [],
    lines: [
      {
        by: "elodie",
        text: "proposal: raise the sponsor rate to €650 a slot from january. we're 2x the list size since we set €400",
      },
      { by: "elodie", text: "sana wes thoughts?" },
      { by: "elodie", text: "i'll put it in the rate card draft so you can see it" },
    ],
  },
  {
    id: "jam-venue",
    kind: "agreedThenPushback",
    title: "Jam venue",
    evidence: [],
    lines: [
      { by: "lotte", text: "lets host the next jam at the studio instead of renting the hall" },
      { by: "femi", text: "yeah fine" },
      { by: "rafa", text: "wait the studio fits like 12 people and we have 30 signups" },
      { by: "lotte", text: "hmm fair" },
    ],
  },
  {
    id: "black-friday-discount",
    kind: "agreedThenPushback",
    title: "Black Friday discount",
    evidence: [],
    lines: [
      { by: "rosa", text: "black friday: 20% off sitewide?" },
      { by: "benji", text: "sure" },
      {
        by: "hana",
        text: "i'm not sure about sitewide, the commission pieces are already basically at cost. can we leave those out?",
      },
    ],
  },
  {
    id: "rewrite-contractor",
    kind: "agreedThenPushback",
    title: "Warehouse app rewrite",
    evidence: [],
    lines: [
      {
        by: "priya",
        text: "i think we hire a contractor for the warehouse app rewrite, we just don't have the time",
      },
      { by: "tomasz", text: "makes sense" },
      {
        by: "delphine",
        text: "the last contractor left us zero tests and we spent 2 months cleaning up. i'd rather push the rewrite to q1 and do it ourselves",
      },
      { by: "priya", text: "hm" },
    ],
  },
  {
    id: "friday-deploy-on-call",
    kind: "partialOpenQuestion",
    title: "Scheduler rewrite deploy",
    evidence: [],
    lines: [
      {
        by: "marcus",
        text: "let's do the scheduler rewrite deploy friday afternoon, traffic is lowest then",
      },
      {
        by: "clem",
        text: "friday works for me but who's on call over the weekend if it breaks? i'm away",
      },
      { by: "ines", text: "not me, i'm at a wedding 😬" },
    ],
  },
  {
    id: "archive-paywall",
    kind: "partialOpenQuestion",
    title: "Paid archive",
    evidence: [],
    lines: [
      { by: "sana", text: "what if we put the archive behind the paid tier from next month" },
      {
        by: "wes",
        text: "i like it in principle. what happens to all the old free links people shared tho, do they just 404?",
      },
    ],
  },
  {
    id: "porto-apartment",
    kind: "partialOpenQuestion",
    title: "Porto workshop stay",
    hard: true,
    evidence: [],
    lines: [
      {
        by: "bea",
        text: "for the porto client workshop i'd book the apartment near their office for 5 nights, €2.1k total",
      },
      {
        by: "arjun",
        text: "the apartment looks amazing 😍 is that inside the budget though? i thought we capped it at 1.8",
      },
      { by: "nico", text: "lol those balconies" },
    ],
  },
  {
    id: "multiplayer-before-demo",
    kind: "sarcasm",
    title: "Multiplayer for the demo",
    evidence: [],
    lines: [
      { by: "femi", text: "what if we add multiplayer before the demo" },
      { by: "gwen", text: "oh great idea, 3 weeks before next fest, love that for us" },
      { by: "rafa", text: "😂😂" },
      { by: "lotte", text: "sure femi and i'll learn netcode by tuesday" },
    ],
  },
  {
    id: "daily-warehouse-sync",
    kind: "sarcasm",
    title: "Daily warehouse sync",
    hard: true,
    evidence: [],
    lines: [
      { by: "oskar", text: "we should have a daily sync with the warehouse team too, 30 min" },
      { by: "delphine", text: "perfect, another meeting. exactly what my calendar needed" },
      { by: "tomasz", text: "lmao" },
    ],
  },
  {
    id: "body-font",
    kind: "earlierProposal",
    title: "Newsletter body font",
    hard: true,
    evidence: [],
    lines: [
      { by: "wes", text: "let's switch the newsletter body font to georgia" },
      {
        by: "wes",
        text: "actually scratch that, georgia renders awful in outlook. new plan: charter, with georgia as the fallback",
      },
      { by: "elodie", text: "georgia sounds good to me!", replyTo: 0 },
    ],
  },
  {
    id: "winter-saturday-hours",
    kind: "earlierProposal",
    title: "Winter studio hours",
    hard: true,
    evidence: [],
    lines: [
      { by: "hana", text: "can we move studio hours to 10-6 on saturdays from january?" },
      {
        by: "rosa",
        text: "honestly i'd rather close saturdays in january and do sundays 12-4, saturday footfall is dead in winter",
      },
      { by: "benji", text: "10-6 saturdays works for me 👍", replyTo: 0 },
      { by: "hana", text: "hmm both could work tbh" },
    ],
  },
];
