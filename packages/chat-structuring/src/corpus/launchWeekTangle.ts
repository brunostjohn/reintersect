import type { ChatScriptSource } from "#script/index";
import { FOUNDING_TEAM } from "./people.ts";

const TRANSCRIPT = `
m01 0:00.0 ada smalltalk | morning all ☕
m02 0:02.6 theo smalltalk | morning! launch week 🚀
m03 0:05.1 mira hero-copy | Hero copy v3 is in Figma. Can someone read it before I hand it to Kai?
m04 0:07.9 ada team-price | Still torn on the team plan. 12 or 15 a seat?
m05 0:10.4 kai invite-spam | Heads up, two design partners say their invite emails went to spam
m06 0:12.8 theo launch-slot | Are we still doing Tuesday 9am Pacific for the launch?
m07 0:14.9 ada hero-copy reply=m03 hard | reading now
m08 0:17.3 mira demo-cut | Demo cut is down to 1:40. Still feels long to me
m09 0:19.6 theo team-price | 15. Every team we talked to compared us to Linear, not to Slack
m10 0:21.2 kai invite-spam | Gmail only so far. Outlook looks fine
m11 0:23.5 ada launch-slot reply=m06 | Tuesday works. Product Hunt first or HN first?
m12 0:25.8 ada hero-copy | "Put your dirtiest self in" made me laugh, not sure it survives a cold read
m13 0:27.4 mira hero-copy hard | that's kind of the point though
m14 0:29.9 kai team-price hard | 15 feels right
m15 0:31.6 theo launch-slot | PH at 12:01 Pacific, HN once Europe is awake
m16 0:34.0 mira demo-cut | We could lose the settings bit at 0:50, nobody cares about settings
m17 0:36.7 kai invite-spam | DKIM passes but the from domain is still the old one
m18 0:38.2 ada smalltalk | whoever restocked the oat milk, thank you 🙏
m19 0:40.5 ada team-price | ok 15, with a launch discount for the first 50 teams?
m20 0:42.9 theo hero-copy | I'd keep the line and put the boring version in the subhead
m21 0:45.1 kai invite-spam | @Theo did you change the sender name in Loops last week?
m22 0:47.0 mira demo-cut | and the agent run at the end could be sped up 2x
m23 0:49.4 theo invite-spam reply=m21 | yes, to "Reintersect team". was that bad?
m24 0:51.2 kai demo-cut hard | can you send me the latest cut?
m25 0:53.6 ada hero-copy | agree with Theo, keep it and add a plain subhead
m26 0:55.0 mira demo-cut reply=m24 | sent, it's the 1:40 one in the launch folder
m27 0:57.3 kai invite-spam | not bad, but a new sender name on the old domain probably looks spoofy to Gmail
m28 0:59.8 theo team-price | discount for 50 teams 👍
m29 1:02.4 theo launch-slot | I'll draft the PH post today
m30 1:04.1 ada smalltalk | brb, investor call
m31 1:07.9 kai invite-spam | Bounce rate on invites is 14% this week
m32 1:10.2 mira team-price | do we show the discount on the pricing page or only in the email?
m33 1:12.6 theo invite-spam hard | that number looks off, we were at 3% last month
m34 1:15.0 kai invite-spam reply=m33 | it's real, Postmark shows the same
m35 1:18.3 mira hero-copy | ok, plain subhead it is. "Chat like you do now. Read it like a board."
m36 1:21.0 theo hero-copy hard | 🔥
m37 1:24.6 mira demo-cut | 1:25 version with the settings bit gone and the run at 2x
m38 1:29.0 kai invite-spam | I'll move the from address back to the verified domain and add a BIMI record
m39 1:31.5 theo smalltalk | anyone else's laptop fan screaming today
m40 1:33.0 mira smalltalk hard | always
m41 1:40.2 theo team-price reply=m32 | pricing page, people screenshot it
m42 1:52.7 kai demo-cut | the 1:25 one is good. the cursor jumps at 0:31 though
m43 2:05.0 mira demo-cut reply=m42 | yeah screen recording glitch, I'll redo that take
m44 2:20.4 theo launch-slot | Do we want a maker comment ready or write it live?
m45 2:41.9 kai invite-spam | from address fixed, sending a test invite to my gmail now
m46 3:02.3 kai invite-spam | inbox ✅
m47 3:05.8 theo invite-spam hard | nice
m48 3:30.0 mira hero-copy | updated Figma with the subhead, @Ada take a look when you're back
m49 4:12.5 theo launch-slot | drafting the maker comment now, will paste it here
m50 6:48.0 ada smalltalk | back. that call went fine
m51 6:55.2 ada hero-copy reply=m48 | looks great. ship it
m52 7:01.7 ada team-price | discount on the pricing page, first 50 teams, 15 after. agreed?
m53 7:04.0 theo team-price hard | yes
m54 7:05.9 kai team-price hard | yep
m55 7:09.4 mira team-price | 👍 I'll add the banner
m56 7:20.0 ada launch-slot | write the maker comment ahead of time, I'll tweak it
m57 7:33.1 ada invite-spam | did the spam thing get sorted?
m58 7:41.6 kai invite-spam reply=m57 | yes, the from domain was the culprit. test invites land in the inbox now
m59 7:47.0 ada invite-spam hard | 🙌
m60 8:10.2 theo launch-slot | maker comment draft: "We built Reintersect because our own Slack turned into a junk drawer"
m61 8:24.9 mira launch-slot | love the junk drawer line
m62 8:31.0 ada launch-slot | swap "junk drawer" for "group chat with no memory"?
m63 8:40.7 theo launch-slot reply=m62 | hmm, junk drawer is more vivid
m64 8:52.3 mira demo-cut | redid the 0:31 take, new cut is in the folder
m65 9:03.8 kai demo-cut hard | watching
m66 9:15.0 ada launch-slot | fine, keep junk drawer
m67 9:31.4 kai demo-cut | perfect. ship that one
m68 9:40.0 mira demo-cut | exporting 4k plus the gif for the hero
m69 9:55.5 theo smalltalk | lunch? thinking the ramen place
m70 9:58.0 kai smalltalk hard | in
m71 10:01.2 mira smalltalk hard | in 🍜
m72 10:30.9 ada hero-copy | one more nit: "Read it like a board" or "Read it like a plan"?
m73 10:44.0 mira hero-copy reply=m72 | board is more concrete. plan sounds like a doc
m74 10:52.6 theo hero-copy hard | +1 board
m75 11:05.1 ada hero-copy | ok, board. done with copy 🎉
m76 11:20.8 theo launch-slot | final plan: PH 12:01 PT Tuesday, HN 6am PT, maker comment written ahead
m77 11:29.3 ada launch-slot hard | 👍
m78 11:31.0 kai invite-spam | added a deploy check so the from domain can't drift again [ref:github:pr:2084]
m79 11:45.6 theo team-price | pricing banner live on staging?
m80 11:52.2 mira team-price reply=m79 | going up after lunch
`;

export const LAUNCH_WEEK_TANGLE: ChatScriptSource = {
  id: "launch-week-tangle",
  title: "Launch-week tangle",
  description:
    "Five launch conversations interleave inside a minute, with small talk and two structurer mistakes.",
  startAt: "2026-10-05T08:58:00.000Z",
  circles: [{ id: "launch", name: "Launch", source: "native" }],
  people: FOUNDING_TEAM,
  conversations: [
    { key: "hero-copy", circleId: "launch", title: "Landing hero copy for launch day" },
    { key: "team-price", circleId: "launch", title: "Team plan price: 12 or 15 a seat" },
    { key: "invite-spam", circleId: "launch", title: "Invite emails landing in spam" },
    { key: "launch-slot", circleId: "launch", title: "Launch day slot and channel plan" },
    { key: "demo-cut", circleId: "launch", title: "Demo video cut for the launch page" },
  ],
  transcript: TRANSCRIPT,
  events: [
    {
      kind: "edit",
      atMs: 9000,
      messageId: "m04",
      text: "Still torn on the team plan price. 12 or 15 a seat?",
    },
    { kind: "reaction", atMs: 41_500, messageId: "m19", actorId: "kai", emoji: "👍" },
    {
      kind: "correction",
      atMs: 130_000,
      actorId: "theo",
      correction: { action: "move", messageId: "m33", to: "invite-spam" },
    },
    { kind: "reaction", atMs: 410_000, messageId: "m46", actorId: "ada", emoji: "🎉" },
    { kind: "reaction", atMs: 491_000, messageId: "m60", actorId: "kai", emoji: "😂" },
    {
      kind: "resource",
      atMs: 691_000,
      conversation: "invite-spam",
      reference: "github:pr:2084",
      resource: "pullRequest",
      state: "open",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 45_100,
        conversation: "invite-spam",
        phase: "waiting",
        waitingOn: ["theo"],
        line: "Kai asked Theo whether the sender name changed in Loops",
        why: "Kai asked Theo a direct question",
      },
      {
        atMs: 49_400,
        conversation: "invite-spam",
        phase: "discussing",
        waitingOn: [],
        line: "Kai thinks the new sender name on the old domain looks spoofy",
        why: "Theo replied",
      },
      {
        atMs: 210_000,
        conversation: "hero-copy",
        phase: "waiting",
        waitingOn: ["ada"],
        line: "Mira updated the subhead and asked Ada to look",
        why: "Mira asked Ada to review",
      },
      {
        atMs: 415_200,
        conversation: "hero-copy",
        phase: "discussing",
        waitingOn: [],
        line: "Ada is happy with the subhead, one wording nit left",
        why: "Ada replied",
      },
      {
        atMs: 429_400,
        conversation: "team-price",
        phase: "agreed",
        waitingOn: [],
        line: "15 a seat, launch discount for the first 50 teams on the pricing page",
        why: "Ada asked for agreement and everyone said yes",
      },
      {
        atMs: 665_100,
        conversation: "hero-copy",
        phase: "agreed",
        waitingOn: [],
        line: 'Hero line stays, plain subhead, "Read it like a board"',
        why: "Ada called the copy done after Mira and Theo backed board",
      },
      {
        atMs: 689_300,
        conversation: "launch-slot",
        phase: "agreed",
        waitingOn: [],
        line: "PH at 12:01 PT Tuesday, HN at 6am PT, maker comment written ahead",
        why: "Theo posted the final plan and Ada approved",
      },
      {
        atMs: 691_000,
        conversation: "invite-spam",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened a PR so the from domain can't drift again",
        why: "A linked PR opened",
      },
    ],
    agreed: [
      {
        atMs: 429_400,
        conversation: "team-price",
        statement:
          "The team plan is 15 a seat, with a launch discount for the first 50 teams shown on the pricing page",
        evidenceMessageIds: ["m52", "m53", "m54", "m55"],
      },
      {
        atMs: 665_100,
        conversation: "hero-copy",
        statement: 'Keep the hero line, add a plain subhead, and say "Read it like a board"',
        evidenceMessageIds: ["m35", "m51", "m73", "m75"],
      },
      {
        atMs: 689_300,
        conversation: "launch-slot",
        statement:
          "Launch on Product Hunt at 12:01 PT Tuesday and HN at 6am PT, with the maker comment written ahead",
        evidenceMessageIds: ["m76", "m77"],
      },
    ],
    proactive: [],
  },
  mistakes: [
    { messageId: "m24", assignedTo: "invite-spam", fixedBy: "recheck" },
    { messageId: "m33", assignedTo: "team-price", fixedBy: "person" },
  ],
};
