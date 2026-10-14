import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_PAST_STATUS: ReadonlyArray<PromiseCase> = [
  {
    id: "fernhill-proposal",
    source: "call",
    category: "pastStatus",
    day: W.mon,
    time: "12:00",
    lines: [
      { by: "ada", text: "did the proposal go to Fernhill?" },
      { by: "kai", text: "I sent it this morning" },
    ],
  },
  {
    id: "old-campaign-archive",
    source: "dm",
    category: "pastStatus",
    day: W.tue,
    time: "09:25",
    lines: [
      { by: "mira", text: "can you archive the old campaign?" },
      { by: "noor", text: "already done" },
    ],
  },
  {
    id: "sla-page",
    source: "dm",
    category: "pastStatus",
    day: W.wed,
    time: "11:10",
    lines: [
      { by: "theo", text: "you were going to update the SLA page?" },
      { by: "juno", text: "I said I'll do it and I did, it went live at ten", decoy: true },
    ],
  },
  {
    id: "search-outage",
    source: "call",
    category: "pastStatus",
    day: W.thu,
    time: "13:00",
    lines: [
      { by: "kai", text: "is the search outage sorted?" },
      { by: "ada", text: "I was on it all morning, it's fixed and deployed", decoy: true },
    ],
  },
  {
    id: "soc2-evidence",
    source: "circleChat",
    category: "pastStatus",
    day: W.fri,
    time: "10:40",
    lines: [
      { by: "noor", text: "what's the state of the SOC2 evidence?" },
      { by: "mira", text: "been on it since Monday, about 80% uploaded", decoy: true },
    ],
  },
  {
    id: "newsletter-send",
    source: "dm",
    category: "pastStatus",
    day: W.mon,
    time: "15:45",
    lines: [
      { by: "juno", text: "did the newsletter go out?" },
      { by: "theo", text: "let me see... yes, it went out at 4", decoy: true },
    ],
  },
  {
    id: "partner-price-sheet",
    source: "dm",
    category: "pastStatus",
    day: W.tue,
    time: "14:30",
    lines: [
      { by: "kai", text: "is the partner aware of the price change?" },
      {
        by: "noor",
        text: "yes. I told her last week I'll send the new sheet, and I sent it the same day",
        decoy: true,
      },
    ],
  },
  {
    id: "sync-rewrite",
    source: "circleChat",
    category: "pastStatus",
    day: W.wed,
    time: "16:15",
    lines: [
      {
        by: "theo",
        text: "merged and shipped. I'll admit that took longer than planned",
        decoy: true,
      },
    ],
  },
  {
    id: "interview-scorecard",
    source: "call",
    category: "pastStatus",
    day: W.thu,
    time: "10:05",
    lines: [
      { by: "ada", text: "how's the interview scorecard coming?" },
      { by: "mira", text: "finished it yesterday, it's in the shared folder" },
    ],
  },
  {
    id: "importer-progress",
    source: "circleChat",
    category: "pastStatus",
    day: W.fri,
    time: "14:00",
    lines: [
      {
        by: "juno",
        text: "update on the importer: parsing works, mapping is half done, blocked on sample files from Fernhill",
      },
    ],
  },
  {
    id: "timezone-bug",
    source: "dm",
    category: "pastStatus",
    day: W.mon,
    time: "10:30",
    lines: [
      {
        by: "noor",
        text: 'remember when you said "I will fix the timezone bug"?',
        decoy: true,
      },
      { by: "kai", text: "fixed it Friday, it's in 4.1.3" },
    ],
  },
  {
    id: "queue-workers-restart",
    source: "circleChat",
    category: "pastStatus",
    day: W.tue,
    time: "11:45",
    lines: [
      { by: "mira", text: "who restarted the queue workers?" },
      {
        by: "theo",
        text: "that was me, I jumped on it as soon as the alert fired",
        decoy: true,
      },
    ],
  },
];
