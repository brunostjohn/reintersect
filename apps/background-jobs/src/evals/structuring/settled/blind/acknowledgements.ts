import type { BlindCase } from "#evals/structuring/settled/blind/types";

export const BLIND_ACKNOWLEDGEMENTS: ReadonlyArray<BlindCase> = [
  {
    id: "dpd-hub-flood",
    kind: "statusFact",
    title: "Courier hub flooded",
    evidence: [],
    lines: [
      {
        by: "priya",
        text: "heads up, dpd says the leipzig hub is flooded. everything routed through there is ~2 days late",
      },
      { by: "oskar", text: "ugh ok" },
      { by: "tomasz", text: "👍 thanks for flagging" },
      { by: "delphine", text: "noted, i'll keep an eye on the support inbox" },
    ],
  },
  {
    id: "sms-provider-outage",
    kind: "statusFact",
    title: "SMS provider outage",
    evidence: [],
    lines: [
      {
        by: "marcus",
        text: "fyi the sms provider is down in portugal since 10, reminders aren't going out",
      },
      { by: "ines", text: "oh no" },
      { by: "yusuf", text: "ok good to know 👍" },
      { by: "marcus", text: "they're saying fixed by 3pm" },
      { by: "clem", text: "kk" },
    ],
  },
  {
    id: "accountant-moved-call",
    kind: "statusFact",
    title: "Q3 call with the accountant",
    hard: true,
    evidence: [],
    lines: [
      { by: "bea", text: "the accountant moved our q3 call to friday 11am, she's out thursday" },
      { by: "arjun", text: "sounds good" },
      { by: "nico", text: "👍" },
    ],
  },
  {
    id: "clay-price-rise",
    kind: "statusFact",
    title: "Clay price rise",
    evidence: [],
    lines: [
      {
        by: "benji",
        text: "clay supplier emailed, prices up 8% from nov 1st",
        reactions: [{ emoji: "👍", by: ["rosa", "hana"] }],
      },
      { by: "hana", text: "boooo" },
      { by: "rosa", text: "figures, everyone's going up this year" },
    ],
  },
  {
    id: "store-page-screens",
    kind: "finishedWork",
    title: "Store page screenshots",
    evidence: [],
    lines: [
      { by: "rafa", text: "store page is updated with the new screenshots + capsule art" },
      { by: "gwen", text: "looks great!!" },
      { by: "femi", text: "perfect 👌" },
      { by: "lotte", text: "the capsule art especially, chefs kiss" },
    ],
  },
  {
    id: "intake-form-live",
    kind: "finishedWork",
    title: "Online intake form",
    evidence: [],
    lines: [
      {
        by: "yusuf",
        text: "online intake form is live for all new bookings, 14 filled in already",
      },
      { by: "marcus", text: "lgtm, nice work" },
      { by: "clem", text: "🙌" },
      { by: "ines", text: "great job!" },
    ],
  },
  {
    id: "issue-template-done",
    kind: "finishedWork",
    title: "New issue template",
    evidence: [],
    lines: [
      {
        by: "elodie",
        text: "finished the new issue template, it's in drafts. dark mode finally doesn't eat the logo",
      },
      { by: "sana", text: "love it" },
      { by: "wes", text: "agreed, way cleaner" },
    ],
  },
  {
    id: "import-box-ship-it",
    kind: "finishedWork",
    title: "Nightly import on the new box",
    hard: true,
    evidence: [],
    lines: [
      {
        by: "tomasz",
        text: "moved the nightly import to the new box, it's been running there in prod since tuesday. 41 min -> 12 min",
      },
      { by: "priya", text: "ship it 🚀" },
      { by: "oskar", text: "absolute legend" },
    ],
  },
  {
    id: "rival-rates",
    kind: "opinion",
    title: "Brightstack's rates",
    evidence: [],
    lines: [
      {
        by: "arjun",
        text: "honestly the new rates at brightstack are insane, nobody is paying €180/h for webflow work",
      },
      { by: "bea", text: "agreed lol" },
      { by: "nico", text: "totally, their clients will churn by spring" },
    ],
  },
  {
    id: "godot-saves",
    kind: "opinion",
    title: "Godot save system",
    evidence: [],
    lines: [
      {
        by: "femi",
        text: "the save system in godot 4 is so much nicer than what we hacked together in unity",
      },
      { by: "lotte", text: "yes 100%" },
      { by: "rafa", text: "true, resources are great" },
    ],
  },
  {
    id: "first-visit-no-shows",
    kind: "opinion",
    title: "Who misses appointments",
    evidence: [],
    lines: [
      {
        by: "clem",
        text: "most no shows are first time patients btw, returning ones basically always turn up",
      },
      { by: "ines", text: "yeah that matches what reception says" },
      { by: "marcus", text: "makes sense, they've got nothing invested yet" },
    ],
  },
  {
    id: "speckled-white-pride",
    kind: "opinion",
    title: "Speckled white glaze",
    hard: true,
    evidence: [],
    lines: [
      {
        by: "hana",
        text: "the speckled white is honestly our best glaze, we should be proud of that one",
      },
      { by: "rosa", text: "we really should, it's gorgeous" },
      { by: "benji", text: "agree its the best one" },
    ],
  },
  {
    id: "pickup-time-question",
    kind: "answeredQuestion",
    title: "Courier pickup time",
    evidence: [],
    lines: [
      { by: "delphine", text: "what time does the dpd driver usually come now?" },
      { by: "oskar", text: "around 15:20 most days" },
      { by: "delphine", text: "perfect thanks" },
    ],
  },
  {
    id: "steam-test-login",
    kind: "answeredQuestion",
    title: "Steam test account",
    evidence: [],
    lines: [
      { by: "gwen", text: "whats the password for the steam test account again?" },
      { by: "rafa", text: "in 1password under 'steam test'" },
      { by: "gwen", text: "ok cool 👍" },
    ],
  },
  {
    id: "logo-permission",
    kind: "answeredQuestion",
    title: "River trust logo",
    hard: true,
    evidence: [],
    lines: [
      { by: "wes", text: "are we allowed to use the river trust logo in the issue?" },
      { by: "sana", text: "yes, they sent it with permission last week" },
      { by: "wes", text: "great" },
    ],
  },
];
