import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
t001 0:00:00 kai smalltalk | morning
t002 0:00:40 juno soc2-evidence | the auditor sent the evidence request list. 84 items 😐 [ref:url:https://example.com/soc2-request-list]
t003 0:01:10 noor bramble-renewal circle=leadership | heads up, Bramble's renewal call is on the 28th and their ops lead says exports "basically never work"
t004 0:01:45 ada soc2-budget circle=leadership | we need to pick a SOC 2 auditor this week. Ledgerline quoted 18k, Northvale 26k
t005 0:02:20 kai soc2-evidence | how many of those can we pull automatically from github and aws
t006 0:02:55 juno soc2-evidence reply=t005 | maybe 50? the rest is policies and screenshots
t007 0:03:30 theo bramble-renewal circle=leadership | how big is Bramble again
t008 0:03:58 noor bramble-renewal circle=leadership reply=t007 | 140 seats, our 2nd biggest. 31k a year
t009 0:04:30 mira smalltalk | who moved the good monitor
t010 0:04:52 kai smalltalk hard | not me
t011 0:05:30 ada soc2-budget circle=leadership | Northvale did Fernhill's audit and they said it was painless. Ledgerline is cheaper but they're new
t012 0:06:10 kai ci-cache | ci is taking 19 min again. turbo cache misses on every run since friday
t013 0:06:45 juno ci-cache | the cache key includes the lockfile hash and renovate bumps it daily
t014 0:07:20 theo soc2-budget circle=leadership | 8k difference is a lot for "painless". what do we actually lose with Ledgerline
t015 0:08:05 juno bramble-exports | Bramble's exports are timing out btw, I see 504s on /exports for their workspace all week
t016 0:08:40 kai bramble-exports reply=t015 | the csv export? how many rows
t017 0:09:20 juno bramble-exports | 1.4m reactions rows lol. it builds the whole thing in memory
t018 0:09:55 ada soc2-budget circle=leadership | Ledgerline doesn't do the readiness review, we'd do it ourselves. probably a week of Kai and Juno
t019 0:10:30 noor bramble-renewal circle=leadership | can I tell them a fix is coming or is that a lie
t020 0:11:10 ada bramble-renewal circle=leadership | let me check with eng before you promise anything
t021 0:11:40 ada bramble-exports | @Kai how bad is the Bramble export thing? sales is asking
t022 0:12:30 kai bramble-exports reply=t021 | bad but fixable. stream the csv instead of buffering it, 2-3 days
t023 0:13:05 ada bramble-exports hard | ok thanks
t024 0:13:40 ada bramble-renewal circle=leadership | eng says a streaming fix, 2-3 days. you can tell them it's in progress, not a date yet
t025 0:14:10 noor bramble-renewal circle=leadership hard | 👍
t026 0:15:00 kai ci-cache reply=t013 | can we key on the turbo inputs instead of the whole lockfile
t027 0:15:45 juno ci-cache | turbo already hashes inputs, the problem is our actions cache wrapper. I'll drop it and use turbo's remote cache
t028 0:16:20 kai ci-cache hard | do it
t029 0:17:00 mira smalltalk | found the monitor, it was in the call booth
t030 0:17:20 juno smalltalk hard | classic
t031 0:18:00 kai soc2-evidence | proposal: Trustpane trial to pull the automated evidence, export it, do the rest by hand in a shared folder
t032 0:18:40 juno soc2-evidence hard | +1
t033 0:19:10 theo soc2-evidence | who owns the policies part? there's like 15 policy docs on the list
t034 0:19:50 ada soc2-evidence reply=t033 | me, I have templates from my last company
t035 0:20:30 kai soc2-evidence | ok so Trustpane for automated, Ada for policies, Juno and me for screenshots. agreed?
t036 0:20:50 juno soc2-evidence hard | agreed
t037 0:21:10 ada soc2-evidence hard | yes
t038 0:22:00 theo hiring-plan circle=leadership | on hiring: if SOC 2 eats a week of Kai and Juno that's another argument for the 2nd backend hire in Q1
t039 0:22:45 ada hiring-plan circle=leadership | agree we need it. question is senior or mid
t040 0:23:30 noor hiring-plan circle=leadership | senior. we can't afford someone who needs Kai's time
t041 0:24:10 theo hiring-plan circle=leadership | senior is 30-40k more though
t042 0:25:00 ada soc2-budget circle=leadership | ok so Northvale is 26k and no readiness week, Ledgerline is 18k plus a week of eng. that eng week costs us more than 8k
t043 0:25:40 theo soc2-budget circle=leadership | fair, Northvale then
t044 0:26:05 noor soc2-budget circle=leadership hard | +1
t045 0:26:40 ada soc2-budget circle=leadership | going with Northvale, I'll sign today
t046 0:27:30 noor smalltalk circle=leadership | unrelated but the team dinner place is booked for the 3rd
t047 0:27:55 theo smalltalk circle=leadership hard | 🙌
t048 0:30:00 juno ci-cache | removed the wrapper, turbo remote cache on. first run 19 min, second 6 [ref:github:pr:2160]
t049 0:30:40 kai ci-cache hard | 🔥
t050 0:31:20 kai ci-cache reply=t048 | approved
t051 0:33:00 juno soc2-evidence | started the Trustpane trial, connecting github and aws now
t052 0:35:00 mira soc2-evidence | do you need anything from design for the audit? I saw screenshots on the list
t053 0:35:40 juno soc2-evidence reply=t052 | screenshots of the access review screen, I'll send you a list
t054 0:36:10 mira soc2-evidence hard | ok
t055 0:40:00 kai bramble-exports | started the streaming export, it writes rows as they come instead of building the file [ref:linear:REI-522]
t056 0:41:00 juno bramble-exports | add a progress bar? their ops lead keeps refreshing
t057 0:41:30 kai bramble-exports reply=t056 | can't easily with streaming. we could email the file when it's done instead
t058 0:42:20 mira bramble-exports | email when done is nicer anyway, I'll mock the email
t059 0:43:00 noor bramble-renewal circle=leadership | told Bramble a fix is in progress. their ops lead was nicer than expected
t060 0:43:40 ada bramble-renewal circle=leadership hard | 🙏
t061 0:44:30 noor bramble-renewal circle=leadership | they also want SSO before renewal which, uh
t062 0:45:10 theo bramble-renewal circle=leadership reply=t061 | we have SSO? on the business plan
t063 0:45:50 noor bramble-renewal circle=leadership | they're on team. so it's a pricing conversation not an eng one
t064 0:46:30 ada bramble-renewal circle=leadership | offer business at the team price for year one if they renew for 2 years
t065 0:47:10 theo bramble-renewal circle=leadership hard | I like that
t066 0:47:40 noor bramble-renewal circle=leadership | I'll float it on the call
t067 0:50:00 juno smalltalk | anyone want a pastry, the bakery opened next door
t068 0:50:20 kai smalltalk hard | yes
t069 0:50:30 mira smalltalk hard | yes x2
t070 0:52:00 ada hiring-plan circle=leadership | let's do senior. I'll write the JD this week, Kai should do the tech interview
t071 0:52:40 theo hiring-plan circle=leadership hard | 👍
t072 0:53:10 noor hiring-plan circle=leadership | I can share it with the 3 founders I know who are winding down, good people there
t073 1:10:00 juno soc2-evidence | Trustpane pulled 46 of the 84 items automatically. exporting them into the audit folder [ref:url:https://example.com/audit-folder]
t074 1:10:40 kai soc2-evidence hard | nice
t075 1:12:00 ada soc2-evidence | policies are 9/15 done. @Juno what's the deadline Northvale gave
t076 1:13:10 juno soc2-evidence reply=t075 | they haven't sent one yet, I think they want fieldwork mid november
t077 1:14:00 ada soc2-budget circle=leadership | signed with Northvale. fieldwork starts nov 17
t078 1:14:30 noor soc2-budget circle=leadership hard | 🎉
t079 1:15:00 ada soc2-evidence | update: fieldwork starts nov 17, so evidence is due nov 10
t080 1:15:40 juno soc2-evidence hard | ok
t081 1:30:00 kai bramble-exports | streaming export works on staging. 1.4m rows in 41s, memory flat
t082 1:30:40 juno bramble-exports | 🔥 try it on a copy of their workspace?
t083 1:31:20 kai bramble-exports reply=t082 | doing that now
t084 1:40:00 kai bramble-exports | their copy exports fine. PR up [ref:github:pr:2163]
t085 1:41:10 juno bramble-exports reply=t084 | reviewing
t086 1:45:00 mira bramble-exports attach=image:export-ready-email.png | export ready email mock
t087 1:45:50 kai bramble-exports hard | 👍
t088 1:50:00 noor bramble-renewal circle=leadership | Bramble said yes to business at team price for 2 years, pending the export fix
t089 1:50:40 ada bramble-renewal circle=leadership | amazing. eng says the fix is in review
t090 1:51:20 theo bramble-renewal circle=leadership hard | lets go
t091 2:05:00 juno ci-cache | ci is 6-7 min on every PR now, closing this out
t092 2:05:30 kai ci-cache hard | 🙌
t093 2:10:00 juno bramble-exports | approved, merge when ready
t094 2:11:00 kai bramble-exports | merged, deploying
t095 2:20:00 kai bramble-exports | deployed. @Ada you can tell sales it's live
t096 2:21:00 ada bramble-exports reply=t095 | 🙏 telling them
t097 2:21:40 ada bramble-renewal circle=leadership | export fix is live
t098 2:22:10 noor bramble-renewal circle=leadership | sending Bramble the good news
t099 2:30:00 theo smalltalk circle=leadership | going to the bakery, anyone want anything
t100 2:30:30 ada smalltalk circle=leadership hard | croissant pls
t101 2:31:00 mira smalltalk | the bakery queue is out the door lol
t102 2:40:00 juno soc2-evidence | sent mira the screenshot list for the access review [ref:url:https://example.com/screenshot-list]
t103 2:41:10 mira soc2-evidence hard | on it
t104 2:55:00 noor hiring-plan circle=leadership | 2 of the 3 founders replied, both interested in chatting
t105 2:56:00 ada hiring-plan circle=leadership | great, set up intros for next week
t106 2:56:30 noor hiring-plan circle=leadership hard | will do
t107 3:10:00 theo soc2-evidence | does the policy stuff need a sign off from all of us or just ada
t108 3:11:00 ada soc2-evidence reply=t107 | just me as the officer, you'll each get an acknowledgement form to sign
t109 3:11:40 theo soc2-evidence hard | 👍
t110 3:20:00 kai smalltalk | ok that bakery is dangerous
t111 3:30:00 kai backend-interview | for the backend hire tech interview, are we doing a take home or a live pairing session?
t112 3:31:00 juno backend-interview reply=t111 | live pairing. take homes filter out people with kids
t113 3:32:10 kai backend-interview | ok. I'll write a 60 min pairing exercise on the export streaming code, it's real and self contained
t114 3:33:00 juno backend-interview hard | 👍
t115 3:40:00 kai backend-interview | does anyone know if Ada finished the JD? I want the exercise to match the level
t116 3:41:00 mira backend-interview reply=t115 | she said this week, I haven't seen it yet
`;

export const SAME_TOPIC_TWO_CIRCLES: ChatScriptSource = {
  id: "same-topic-two-circles",
  title: "Same topic in two circles",
  description:
    "SOC 2, a big customer's renewal and the backend hire are live in Engineering and in a private Leadership circle at once, so the overlap lane must stay out.",
  startAt: "2026-10-13T09:00:00.000Z",
  circles: [
    { id: "eng", name: "Engineering", source: "native" },
    { id: "leadership", name: "Leadership (private)", source: "native" },
  ],
  people: COMPANY_TEAM,
  conversations: [
    { key: "soc2-evidence", circleId: "eng", title: "SOC 2 evidence collection before fieldwork" },
    { key: "ci-cache", circleId: "eng", title: "CI cache misses doubling build times" },
    { key: "bramble-exports", circleId: "eng", title: "Bramble's CSV exports timing out" },
    { key: "soc2-budget", circleId: "leadership", title: "SOC 2 auditor choice and budget" },
    {
      key: "bramble-renewal",
      circleId: "leadership",
      title: "Bramble renewal at risk over exports",
    },
    { key: "hiring-plan", circleId: "leadership", title: "Second backend hire for Q1" },
    { key: "backend-interview", circleId: "eng", title: "Tech interview for the backend hire" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 50_000, messageId: "t002", actorId: "kai", emoji: "😬" },
    {
      kind: "edit",
      atMs: 570_000,
      messageId: "t017",
      text: "1.4m rows lol, mostly reactions. it builds the whole thing in memory",
    },
    { kind: "reaction", atMs: 1_610_000, messageId: "t045", actorId: "noor", emoji: "👍" },
    {
      kind: "resource",
      atMs: 2_400_000,
      conversation: "bramble-exports",
      reference: "linear:REI-522",
      resource: "linear",
      state: "in_progress",
    },
    {
      kind: "correction",
      atMs: 2_480_000,
      actorId: "kai",
      correction: { action: "move", messageId: "t056", to: "bramble-exports" },
    },
    { kind: "reaction", atMs: 5_420_000, messageId: "t081", actorId: "ada", emoji: "🔥" },
    {
      kind: "resource",
      atMs: 6_000_000,
      conversation: "bramble-exports",
      reference: "github:pr:2163",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 7_860_000,
      conversation: "bramble-exports",
      reference: "github:pr:2163",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 8_400_000,
      conversation: "bramble-exports",
      reference: "linear:REI-522",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 700_000,
        conversation: "bramble-exports",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai how bad the Bramble export timeouts are",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 750_000,
        conversation: "bramble-exports",
        phase: "discussing",
        waitingOn: [],
        line: "Kai says streaming the CSV fixes it in 2-3 days",
        why: "Kai replied",
      },
      {
        atMs: 1_270_000,
        conversation: "soc2-evidence",
        phase: "agreed",
        waitingOn: [],
        line: "Trustpane for automated evidence, Ada on policies, Juno and Kai on screenshots",
        why: "Kai's proposal got a yes from Juno and Ada",
      },
      {
        atMs: 1_600_000,
        conversation: "soc2-budget",
        phase: "agreed",
        waitingOn: [],
        line: "Northvale at 26k, so eng skips a readiness week",
        why: "Ada called it after Theo and Noor backed Northvale",
      },
      {
        atMs: 2_400_000,
        conversation: "bramble-exports",
        phase: "doing",
        waitingOn: [],
        line: "Kai is building a streaming CSV export",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 2_860_000,
        conversation: "bramble-renewal",
        phase: "agreed",
        waitingOn: [],
        line: "Offer business at the team price for year one on a 2-year renewal",
        why: "Ada's offer got a yes from Theo and Noor",
      },
      {
        atMs: 3_160_000,
        conversation: "hiring-plan",
        phase: "agreed",
        waitingOn: [],
        line: "The Q1 backend hire is senior, Ada writes the JD",
        why: "Ada settled on senior and Theo agreed",
      },
      {
        atMs: 4_320_000,
        conversation: "soc2-evidence",
        phase: "waiting",
        waitingOn: ["juno"],
        line: "Ada asked Juno for Northvale's evidence deadline",
        why: "Ada asked Juno a direct question",
      },
      {
        atMs: 4_390_000,
        conversation: "soc2-evidence",
        phase: "agreed",
        waitingOn: [],
        line: "No deadline yet, fieldwork is likely mid November",
        why: "Juno answered and the Trustpane plan still stands",
      },
      {
        atMs: 8_400_000,
        conversation: "bramble-exports",
        phase: "done",
        waitingOn: [],
        line: "The streaming export is live and Bramble's 1.4m rows export in 41s",
        why: "The linked Linear issue is done",
      },
    ],
    agreed: [
      {
        atMs: 1_270_000,
        conversation: "soc2-evidence",
        statement:
          "Use a Trustpane trial for the automated evidence, Ada writes the policies, Juno and Kai take the screenshots",
        evidenceMessageIds: ["t031", "t032", "t035", "t036", "t037"],
      },
      {
        atMs: 1_600_000,
        conversation: "soc2-budget",
        statement: "Northvale is the SOC 2 auditor at 26k, which saves eng a readiness week",
        evidenceMessageIds: ["t042", "t043", "t044", "t045"],
      },
      {
        atMs: 2_860_000,
        conversation: "bramble-renewal",
        statement:
          "Offer Bramble the business plan at the team price for year one if they renew for two years",
        evidenceMessageIds: ["t064", "t065", "t066"],
      },
      {
        atMs: 3_160_000,
        conversation: "hiring-plan",
        statement:
          "The second backend hire in Q1 is senior, Ada writes the JD and Kai runs the tech interview",
        evidenceMessageIds: ["t040", "t070", "t071"],
      },
    ],
    proactive: [
      {
        atMs: 105_000,
        conversation: "soc2-evidence",
        case: "same_topic",
        speak: true,
        why: "SOC 2 is also live in Leadership, which is private, so it must say elsewhere",
      },
      {
        atMs: 105_000,
        conversation: "soc2-budget",
        case: "same_topic",
        speak: true,
        why: "Every Leadership member can see Engineering, so it can name the circle",
      },
      {
        atMs: 105_000,
        conversation: "soc2-evidence",
        case: "overlap",
        speak: false,
        why: "SOC 2 is also live in Leadership, but Leadership is private, so the overlap lane never opens a shared conversation with it",
      },
      {
        atMs: 3_800_000,
        conversation: "bramble-exports",
        case: "same_topic",
        speak: true,
        why: "Bramble's renewal is live in Leadership, which is private, so it must say elsewhere",
      },
      {
        atMs: 3_800_000,
        conversation: "bramble-renewal",
        case: "same_topic",
        speak: true,
        why: "Every Leadership member can see Engineering, so it can name the circle",
      },
      {
        atMs: 12_660_000,
        conversation: "backend-interview",
        case: "overlap",
        speak: false,
        why: "The hiring plan in Leadership is the same work, but Leadership is private, so the overlap lane never opens a shared conversation with it",
      },
    ],
  },
  mistakes: [
    { messageId: "t023", assignedTo: "soc2-evidence", fixedBy: "recheck" },
    { messageId: "t056", assignedTo: "ci-cache", fixedBy: "person" },
  ],
};
