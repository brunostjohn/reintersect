import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
f001 0:00.0 mira smalltalk | morning!! friday 🎉
f002 0:04.2 theo smalltalk | FRIDAY
f003 0:07.9 juno smalltalk attach=gif:party-parrot.gif |
f004 0:31.5 noor smalltalk | ok who's in the office today, i brought croissants
f005 0:44.0 ada smalltalk | 🙋 save me an almond one
f006 1:12.6 kai pg-freeze | heads up, postgres 17 upgrade is tonight. proposing a deploy freeze from 3pm so nothing lands mid-upgrade
f007 1:16.0 kai smalltalk hard | also morning 👋
f008 1:39.8 mira smalltalk | almond ones are gone already sorry ada
f009 1:45.1 ada smalltalk hard | betrayal
f010 2:20.4 juno pg-freeze | 3pm works. my migration PR needs to land before that though [ref:github:pr:2118]
f011 2:31.0 theo smalltalk | lol
f012 3:05.7 noor bramble-churn | not great news. Bramble's ops lead emailed, they're "evaluating alternatives" before renewal. main complaint is notification noise
f013 3:22.9 mira bramble-churn | oof. can you forward it?
f014 3:40.3 noor bramble-churn reply=f013 | forwarded to you and ada
f015 3:58.0 kai pg-freeze reply=f010 | get it in by 2 and i'll review whenever
f016 4:30.6 theo smalltalk | is anyone else doing the 10k on sunday or just me
f017 4:41.2 juno smalltalk hard | just you lol
f018 5:15.9 ada bramble-churn | ok that's actually bad, they were our first paid team
f019 5:30.0 theo smalltalk | in my defence the medal is very shiny
f020 5:36.4 mira smalltalk hard | 😂
f021 6:10.2 ada pg-freeze hard | +1 on the 3pm freeze
f022 6:45.0 mira bramble-churn | read it. it's mostly per-message pings in busy circles, they want a digest
f023 7:02.6 theo bramble-churn | the digest is literally shipping next week
f024 7:40.8 juno smalltalk hard | migrating my plants to the new flat this weekend, wish me luck
f025 7:52.0 kai smalltalk hard | zero downtime migration?
f026 8:01.3 juno smalltalk hard | lol two casualties already
f027 40:12.0 kai pg-freeze | runbook for tonight [ref:url:https://example.com/runbooks/pg17-upgrade], pls skim if you're on call
f028 40:55.3 theo pg-freeze | can the digest hotfix still go out before the freeze? it's tiny [ref:github:pr:2120]
f029 41:30.0 kai pg-freeze reply=f028 | if it's merged by 2 yes. after that it waits till monday
f030 41:42.6 theo pg-freeze hard | deal
f031 42:20.4 noor smalltalk | anyone want to do lunch at the taco place
f032 42:31.0 juno smalltalk hard | yes
f033 42:35.7 theo smalltalk hard | yes 🌮
f034 43:02.2 ada smalltalk | taco place closes at 2 on fridays fyi
f035 43:10.0 noor smalltalk hard | noooo
f036 43:15.5 noor smalltalk hard | ok 12:30 then
f037 44:01.8 ada bramble-churn | @Noor can you set up a call with their ops lead early next week? want to talk to her myself
f038 44:40.5 noor bramble-churn reply=f037 | on it, she usually does tuesdays
f039 44:52.0 ada bramble-churn hard | perfect
f040 45:30.9 juno smalltalk hard | the real deploy freeze is the office AC btw, it's 16 degrees in here
f041 45:41.2 mira smalltalk attach=gif:penguin-shiver.gif |
f042 45:50.0 kai smalltalk hard | i'm wearing my coat inside
f043 46:05.0 mira smalltalk | who keeps setting it to 16 anyway
f044 46:12.3 theo smalltalk hard | facilities ticket incoming lol
f045 46:20.3 theo bramble-churn | should we offer them early access to the digest? i can flip the flag for their workspace today
f046 46:58.7 mira bramble-churn | yes, and mute the bot pings in their ops circle meanwhile
f047 1:30:05 juno smalltalk | random q, what's everyone listening to, need a new focus playlist
f048 1:30:40 theo smalltalk | lofi forever
f049 1:31:02 kai smalltalk | zelda ost. no notes
f050 1:31:30 mira smalltalk | rain sounds and absolutely nothing else
f051 1:31:44 juno smalltalk hard | ok rain it is
f052 1:31:58 noor smalltalk | rain is a vibe
f053 1:32:10 theo smalltalk hard | lofi gang stays winning
f054 1:33:10 noor smalltalk | someone posted the "it works on my machine" meme in the sales circle and i finally get it
f055 1:33:30 ada smalltalk hard | welcome to engineering
f056 1:34:02 kai smalltalk attach=gif:this-is-fine.gif |
f057 1:36:45 juno pg-freeze | migration PR is green, @Kai ready when you are
f058 1:38:20 kai pg-freeze reply=f057 | approved
f059 1:38:31 juno pg-freeze hard | merging
f060 1:40:12 theo bramble-churn | flag is on for bramble, digest early access is live in their workspace
f061 1:40:40 noor bramble-churn hard | 🙏
f062 2:50:10 noor smalltalk | wait is it juno's birthday today?? linkedin says so
f063 2:50:48 juno smalltalk hard | ...maybe
f064 2:50:55 ada smalltalk | WHAT
f065 2:51:03 theo smalltalk | happy birthday juno 🎂🎂
f066 2:51:09 mira smalltalk hard | 🎉🎉🎉
f067 2:51:30 kai smalltalk | hbd!! cake at 3?
f068 2:51:58 noor smalltalk | i'll grab one on the way back from lunch
f069 2:52:20 juno smalltalk | you all really don't have to 🙈
f070 2:52:31 ada smalltalk hard | we do
f071 2:52:45 theo smalltalk attach=gif:birthday-cat.gif |
f072 4:05:12 mira smalltalk | the tacos were worth it, i'm going to nap under my desk
f073 4:05:30 kai smalltalk hard | same
f074 4:06:44 theo pg-freeze | digest hotfix merged [ref:github:pr:2120], that's my last deploy before the freeze
f075 5:20:02 noor smalltalk | cake is in the kitchen. chocolate. go go go
f076 5:20:15 juno smalltalk hard | 🥹
f077 5:20:40 ada smalltalk | singing in 2 min, everyone to the kitchen
f078 5:21:02 mira smalltalk hard | deploying the candles
f079 5:21:20 theo smalltalk hard | 🔥
f080 5:29:30 kai pg-freeze | freeze starts now. nothing merges to main until i say so tonight
f081 5:29:52 juno pg-freeze hard | ack
f082 5:30:10 ada pg-freeze | who's on call with you tonight?
f083 5:30:44 kai pg-freeze reply=f082 | juno, birthday and all. i tried to talk her out of it
f084 5:31:30 ada pg-freeze | ok thank you both. ping here if anything looks off
f085 5:33:10 mira smalltalk | that cake was illegal
f086 5:33:22 noor smalltalk hard | 10/10
f087 5:34:00 juno smalltalk | ok i'm crying a little
f088 6:30:08 noor bramble-churn | call with Bramble booked for tuesday 10am. @Ada want me there or just you?
f089 6:31:15 ada bramble-churn reply=f088 | come, you know their history better than i do
f090 6:31:40 noor bramble-churn hard | 👍
f091 6:32:20 ada bramble-churn | and i'll reply to the email myself today: sorry, digest early access is on, call tuesday. sound right?
f092 6:32:50 mira bramble-churn hard | yes
f093 6:32:58 theo bramble-churn hard | yep
f094 6:33:10 noor bramble-churn hard | perfect
f095 6:40:03 theo smalltalk | ok weekend plans go. i have the 10k and then i'm lying on the floor
f096 6:40:40 mira smalltalk | wedding in porto, already dreading the dancing
f097 6:41:05 kai smalltalk hard | upgrade tonight then sleeping all saturday
f098 6:41:30 juno smalltalk | plants. so many plants
f099 6:41:52 noor smalltalk | nothing!! for the first time in a month
f100 6:42:10 ada smalltalk | hiking if the rain holds off
f101 6:42:30 theo smalltalk hard | love that for all of us
f102 6:43:05 kai smalltalk | porto!! eat a francesinha for me
f103 6:43:15 mira smalltalk hard | obviously
f104 6:44:00 ada bramble-churn | sent the reply to bramble, cc'd noor
f105 10:30:05 kai pg-freeze | starting the upgrade. maintenance banner is up [ref:linear:REI-441]
f106 10:30:40 juno pg-freeze hard | here
f107 10:52:18 kai pg-freeze | pg_upgrade done, running analyze now
f108 10:53:00 juno smalltalk | btw thank you for the cake everyone, best birthday at work ever 🥹
f109 10:53:20 kai smalltalk hard | ❤️
f110 11:20:44 kai pg-freeze | all green. p95 on the inbox query went from 180ms to 120ms 👀
f111 11:21:10 juno pg-freeze hard | nice
f112 11:22:30 kai pg-freeze | freeze lifted, banner down. go enjoy your weekends
f113 11:23:00 ada pg-freeze hard | legends 🙌
f114 11:24:10 mira smalltalk | goodnight all 🌙
f115 11:24:30 noor smalltalk | night 🌙
f116 11:25:02 ada smalltalk hard | 💤
`;

export const SMALLTALK_FRIDAY: ChatScriptSource = {
  id: "smalltalk-friday",
  title: "Small-talk Friday",
  description:
    "A Friday of banter, GIFs and a birthday, with a deploy freeze and a churn-risk email running through it.",
  startAt: "2026-10-09T07:30:00.000Z",
  circles: [{ id: "general", name: "General", source: "native" }],
  people: COMPANY_TEAM,
  conversations: [
    {
      key: "pg-freeze",
      circleId: "general",
      title: "Friday deploy freeze for the Postgres 17 upgrade",
    },
    {
      key: "bramble-churn",
      circleId: "general",
      title: "Bramble churn risk over notification noise",
    },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 80_000, messageId: "f006", actorId: "ada", emoji: "👍" },
    { kind: "reaction", atMs: 200_000, messageId: "f012", actorId: "ada", emoji: "😬" },
    {
      kind: "correction",
      atMs: 2_520_000,
      actorId: "theo",
      correction: { action: "move", messageId: "f028", to: "pg-freeze" },
    },
    { kind: "reaction", atMs: 2_750_000, messageId: "f041", actorId: "juno", emoji: "😂" },
    { kind: "reaction", atMs: 6_030_000, messageId: "f060", actorId: "mira", emoji: "🙌" },
    { kind: "reaction", atMs: 10_270_000, messageId: "f065", actorId: "juno", emoji: "❤️" },
    { kind: "reaction", atMs: 19_780_000, messageId: "f080", actorId: "theo", emoji: "🫡" },
    { kind: "reaction", atMs: 23_560_000, messageId: "f091", actorId: "kai", emoji: "👍" },
    {
      kind: "resource",
      atMs: 37_805_000,
      conversation: "pg-freeze",
      reference: "linear:REI-441",
      resource: "linear",
      state: "in_progress",
    },
    { kind: "reaction", atMs: 40_850_000, messageId: "f110", actorId: "ada", emoji: "🎉" },
    {
      kind: "resource",
      atMs: 40_950_000,
      conversation: "pg-freeze",
      reference: "linear:REI-441",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 370_200,
        conversation: "pg-freeze",
        phase: "agreed",
        waitingOn: [],
        line: "Deploy freeze from 3pm for tonight's Postgres 17 upgrade",
        why: "Kai proposed it, Juno and Ada agreed",
      },
      {
        atMs: 2_641_800,
        conversation: "bramble-churn",
        phase: "waiting",
        waitingOn: ["noor"],
        line: "Ada asked Noor to set up a call with Bramble's ops lead",
        why: "Ada asked Noor a direct question",
      },
      {
        atMs: 2_680_500,
        conversation: "bramble-churn",
        phase: "discussing",
        waitingOn: [],
        line: "Noor is booking a call with Bramble's ops lead for Tuesday",
        why: "Noor replied",
      },
      {
        atMs: 23_590_000,
        conversation: "bramble-churn",
        phase: "agreed",
        waitingOn: [],
        line: "Ada replies to Bramble today, digest early access is on, call on Tuesday",
        why: "Ada asked and Mira, Theo and Noor said yes",
      },
      {
        atMs: 37_805_000,
        conversation: "pg-freeze",
        phase: "doing",
        waitingOn: [],
        line: "Kai is running the Postgres 17 upgrade behind the freeze",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 40_950_000,
        conversation: "pg-freeze",
        phase: "done",
        waitingOn: [],
        line: "Upgrade done, inbox p95 down to 120ms, freeze lifted",
        why: "The linked Linear issue is done",
      },
    ],
    agreed: [
      {
        atMs: 370_200,
        conversation: "pg-freeze",
        statement: "Deploys freeze from 3pm today so nothing lands during the Postgres 17 upgrade",
        evidenceMessageIds: ["f006", "f010", "f021"],
      },
      {
        atMs: 23_590_000,
        conversation: "bramble-churn",
        statement:
          "Ada replies to Bramble's email herself today, with digest early access on and a call on Tuesday",
        evidenceMessageIds: ["f091", "f092", "f093", "f094"],
      },
    ],
    proactive: [],
  },
  mistakes: [
    { messageId: "f018", assignedTo: "smalltalk", fixedBy: "recheck" },
    { messageId: "f028", assignedTo: "bramble-churn", fixedBy: "person" },
  ],
};
