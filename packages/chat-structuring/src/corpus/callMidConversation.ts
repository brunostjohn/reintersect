import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
c001 0:00:00 noor pilot-scope | Fernhill pilot kickoff is at 2:30. they want to know which teams go first
c002 0:00:35 theo pilot-scope | support for sure, they're the ones drowning in threads nobody can find
c003 0:01:10 ada smalltalk | afternoon all
c004 0:01:40 noor pilot-scope | their CTO wants platform in too, which is like 60 people
c005 0:02:20 kai sso-loop | Fernhill admins are stuck in an SSO redirect loop since this morning. okta, us, okta, us, forever
c006 0:02:55 juno sso-loop reply=c005 | only admins or everyone?
c007 0:03:30 kai sso-loop | only the 3 admins so far. normal members get in fine
c008 0:03:55 juno sso-loop | did anything change in our okta config yesterday
c009 0:04:20 kai sso-loop reply=c008 | not that I know of. checking the deploy log
c010 0:04:45 ada pilot-scope | 60 is too many for week one. support is 25ish?
c011 0:05:15 noor pilot-scope reply=c010 | 22 in support, 18 in platform if we only take the core team
c012 0:05:50 theo pilot-scope | 40 seats is a nice pilot. 6 weeks?
c013 0:06:20 juno sso-loop | admins have the scim group attached right? bet the role mapping bounces them back
c014 0:07:00 kai sso-loop reply=c013 | ooh maybe. the admin role check runs before the session is written
c015 0:07:40 mira smalltalk | anyone else's calendar showing the kickoff twice
c016 0:08:00 noor smalltalk hard | yes, sent a fix, delete the old one
c017 0:08:50 mira webhook-docs | unrelated but a partner dev emailed that the webhook docs don't mention the retry headers at all
c018 0:09:30 juno webhook-docs reply=c017 | they're right, we added X-Reintersect-Retry in august and never documented it
c019 0:10:10 mira webhook-docs | can I just add a section or does it need an eng review
c020 0:10:45 juno webhook-docs reply=c019 | add it, tag me and I'll check the header names
c021 0:11:30 ada pilot-scope | do we want them on the business plan for the pilot so SSO is included?
c022 0:12:10 noor pilot-scope | yes, everything unlocked for the pilot. pricing after is a separate question
c023 0:12:50 theo pilot-scope hard | makes sense
c024 0:13:20 ada pilot-scope | and we keep it to their one workspace, no cross org connections yet
c025 0:13:40 noor pilot-scope hard | yep
c026 0:14:20 kai sso-loop | reproduced it locally with an admin in a scim group. it's the role check
c027 0:14:50 juno sso-loop hard | called it
c028 0:15:30 ada sso-loop | @Kai can we fix it before the kickoff? they'll try to log in during the call
c029 0:16:10 kai sso-loop reply=c028 | not safely in 15 min. I can send their admins a temporary bypass link
c030 0:16:40 ada sso-loop hard | do that
c031 0:17:20 noor pilot-scope | agenda for the call: teams and seats, timeline, success criteria, SSO status
c032 0:18:00 theo pilot-scope | success criteria = support finds answers faster? we need a number
c033 0:18:40 noor pilot-scope reply=c032 | they said "fewer lost decisions". I'll ask for a number on the call
c034 0:19:30 mira webhook-docs | section drafted, @Juno can you check the header names [ref:github:pr:2171]
c035 0:20:10 juno webhook-docs reply=c034 | looking after the call
c036 0:21:00 kai sso-loop | bypass links sent to the 3 admins
c037 0:21:40 noor sso-loop hard | thank you 🙏
c038 0:22:10 theo smalltalk | coffee before the call?
c039 0:22:30 ada smalltalk hard | yes
c040 0:23:30 noor pilot-scope | call starting, link's in the invite
c041 0:24:10 theo smalltalk | joining
c042 0:24:30 kai smalltalk hard | 2 min
c043 0:25:10 ada smalltalk | my mic is cursed, rejoining
c044 0:25:40 juno smalltalk | not joining, holding the fort here
c045 0:27:00 mira smalltalk | lol their CTO's cat is on camera
c046 0:27:20 juno smalltalk hard | 😹
c047 0:31:00 juno webhook-docs | header names are right except X-Reintersect-Attempt, it's 1-based not 0-based
c048 0:31:40 mira webhook-docs hard | fixing
c049 0:33:10 juno webhook-docs | also the example payload still says post.created, it's conversation.created now
c050 0:33:50 mira webhook-docs reply=c049 | ugh, fixing that too
c051 0:35:20 juno smalltalk | is the call going ok? quiet in here
c052 0:35:50 mira smalltalk hard | going well I think
c053 0:40:00 juno webhook-docs | approved the docs PR
c054 0:40:30 mira webhook-docs hard | merging
c055 0:48:00 juno sso-loop | started on the role check fix while you're all in the call [ref:github:pr:2174]
c056 0:52:10 juno smalltalk | 15 min over, classic kickoff
c057 0:58:30 noor pilot-scope | recap: support and platform core team, 40 seats, 6 weeks from Nov 3, everything unlocked. all good?
c058 0:58:55 ada pilot-scope hard | yes
c059 0:59:10 theo pilot-scope hard | yep
c060 0:59:40 kai pilot-scope hard | 👍
c061 1:00:20 noor pilot-pricing | they asked what pricing looks like after the pilot. thinking business at 20% off for year one?
c062 1:01:00 theo pilot-pricing | 20% feels generous for a 40 seat pilot that might become 300
c063 1:01:40 ada pilot-pricing | depends if they commit to a rollout. discount only for 150+ seats?
c064 1:02:30 noor pilot-pricing reply=c063 | I like tying it to rollout size
c065 1:03:10 kai sso-loop | @Juno saw your PR, nice. their admins said the bypass worked during the call
c066 1:03:50 juno sso-loop reply=c065 | cool, it needs a test with a scim admin then it's ready
c067 1:04:30 noor pilot-scope | success criteria they gave: 30% fewer "where did we decide this" questions in support by week 6
c068 1:05:10 theo pilot-scope | how do we even measure that
c069 1:05:50 noor pilot-scope reply=c068 | they tag those questions in their helpdesk and send us a weekly export
c070 1:06:30 theo pilot-scope hard | ok smart
c071 1:07:00 kai pilot-scope | do they need anything from eng before Nov 3?
c072 1:07:40 noor pilot-scope reply=c071 | SSO working and a data export at the end, that's it
c073 1:08:10 mira smalltalk | the cat stole the show tbh
c074 1:08:30 theo smalltalk hard | best kickoff ever
c075 1:10:00 ada pilot-pricing | draft: business plan, 15% off year one if they go past 150 seats, list price otherwise
c076 1:10:40 theo pilot-pricing hard | better
c077 1:11:20 noor pilot-pricing | I'd hold it until week 4, no point negotiating before they've seen value
c078 1:12:00 ada pilot-pricing | agree on holding. not sold on 15% yet tho
c079 1:15:00 juno sso-loop | added the scim admin test, PR is ready for review
c080 1:15:40 kai sso-loop reply=c079 | reviewing now
c081 1:18:00 mira webhook-docs | also adding a curl example while I'm in there
c082 1:18:30 juno webhook-docs hard | 👍
c083 1:20:00 kai sso-loop | approved. ship it
c084 1:21:00 juno sso-loop | merged, deploying
c085 1:30:00 juno sso-loop | deployed. @Noor can you ask their admins to try the normal login
c086 1:31:10 noor sso-loop reply=c085 | asking
c087 1:40:00 noor sso-loop | all 3 admins logged in normally 🎉
c088 1:40:30 kai sso-loop hard | 🙌
c089 1:41:00 juno sso-loop hard | finally
c090 1:42:00 noor sso-loop | they asked if this can happen to other customers
c091 1:43:10 kai sso-loop reply=c090 | only orgs with scim admins, we checked, Fernhill was the only one
c092 1:45:00 mira pilot-scope | I'll make them a pilot welcome page with the success criteria on it
c093 1:45:40 noor pilot-scope reply=c092 | yes pls, they'll love that
c094 1:50:00 ada smalltalk | that went well everyone
c095 1:50:30 theo smalltalk hard | 💪
c096 2:05:00 mira pilot-scope attach=image:fernhill-welcome.png | welcome page draft
c097 2:05:40 noor pilot-scope hard | perfect
c098 2:10:00 theo pilot-pricing | looked at our other pilots, nobody got more than 10% off. 15 is a lot
c099 2:10:40 noor pilot-pricing reply=c098 | they're 300 seats potential tho, the others were 30
c100 2:11:30 theo pilot-pricing | fair. let's decide in week 4 with real usage numbers
c101 2:12:00 ada pilot-pricing hard | ok
c102 2:14:00 noor pilot-pricing | fyi their procurement takes 6 weeks, so week 4 is actually late
c103 2:14:40 ada pilot-pricing reply=c102 | then week 3. @Noor put it on the calendar
c104 2:15:10 noor pilot-pricing hard | done
c105 2:20:00 juno webhook-docs | partner dev says the docs are clear now, closing this
c106 2:20:30 mira webhook-docs hard | 🎉
c107 2:30:00 kai smalltalk | is there cake left from yesterday
c108 2:30:20 mira smalltalk hard | there was. past tense
c109 2:31:00 kai smalltalk hard | 😔
c110 2:40:00 juno pilot-scope | I missed the kickoff call. how many seats did Fernhill land on and when does the pilot start? setting up their workspace groups
c111 2:41:30 mira pilot-scope | did their CTO say anything about the mobile apps on the call?
c112 2:42:10 noor pilot-scope reply=c111 | not a word, it never came up
`;

export const CALL_MID_CONVERSATION: ChatScriptSource = {
  id: "call-mid-conversation",
  title: "A call mid-conversation",
  description:
    "A design partner kickoff call lands in the middle of the pilot chat; its topics fan out to two existing conversations and open a new one, and someone who missed it asks what it agreed.",
  startAt: "2026-10-14T14:00:00.000Z",
  circles: [{ id: "partners", name: "Design partners", source: "native" }],
  people: COMPANY_TEAM,
  conversations: [
    {
      key: "pilot-scope",
      circleId: "partners",
      title: "Fernhill pilot scope: which teams go first",
    },
    { key: "sso-loop", circleId: "partners", title: "Okta SSO redirect loop for Fernhill admins" },
    { key: "pilot-pricing", circleId: "partners", title: "Fernhill pricing after the pilot" },
    { key: "webhook-docs", circleId: "partners", title: "Webhook docs missing the retry headers" },
  ],
  transcript: TRANSCRIPT,
  events: [
    {
      kind: "resource",
      atMs: 1_170_000,
      conversation: "webhook-docs",
      reference: "github:pr:2171",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "call",
      atMs: 1_440_000,
      callId: "call-fernhill-kickoff",
      circleId: "partners",
      state: "started",
      topics: [],
    },
    { kind: "reaction", atMs: 1_625_000, messageId: "c045", actorId: "theo", emoji: "😂" },
    {
      kind: "resource",
      atMs: 2_430_000,
      conversation: "webhook-docs",
      reference: "github:pr:2171",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 2_880_000,
      conversation: "sso-loop",
      reference: "github:pr:2174",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "call",
      atMs: 3_480_000,
      callId: "call-fernhill-kickoff",
      circleId: "partners",
      state: "ended",
      topics: [
        {
          conversation: "pilot-scope",
          summary:
            "Fernhill starts with its support and platform core teams, 40 seats for six weeks from Nov 3, everything unlocked",
          agreed: true,
        },
        {
          conversation: "sso-loop",
          summary: "Fernhill's admins got in with the bypass links; the role check fix ships today",
          agreed: false,
        },
        {
          conversation: "pilot-pricing",
          summary: "Fernhill asked what pricing looks like after the pilot",
          agreed: false,
        },
      ],
    },
    { kind: "reaction", atMs: 3_520_000, messageId: "c057", actorId: "mira", emoji: "👍" },
    {
      kind: "correction",
      atMs: 4_070_000,
      actorId: "noor",
      correction: { action: "move", messageId: "c071", to: "pilot-scope" },
    },
    {
      kind: "resource",
      atMs: 4_860_000,
      conversation: "sso-loop",
      reference: "github:pr:2174",
      resource: "pullRequest",
      state: "merged",
    },
    { kind: "reaction", atMs: 6_010_000, messageId: "c087", actorId: "ada", emoji: "🎉" },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "pilot-scope",
        phase: "discussing",
        waitingOn: [],
        line: "Noor asks which Fernhill teams go first in the pilot",
        why: "The conversation started",
      },
      {
        atMs: 930_000,
        conversation: "sso-loop",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai whether the SSO loop can be fixed before the kickoff",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 970_000,
        conversation: "sso-loop",
        phase: "discussing",
        waitingOn: [],
        line: "Kai is sending bypass links instead of a rushed fix",
        why: "Kai replied",
      },
      {
        atMs: 1_170_000,
        conversation: "webhook-docs",
        phase: "doing",
        waitingOn: [],
        line: "Mira drafted the retry headers section for Juno to check",
        why: "A linked PR opened",
      },
      {
        atMs: 2_430_000,
        conversation: "webhook-docs",
        phase: "done",
        waitingOn: [],
        line: "The webhook docs now cover the retry headers",
        why: "The linked PR merged",
      },
      {
        atMs: 2_880_000,
        conversation: "sso-loop",
        phase: "doing",
        waitingOn: [],
        line: "Juno is fixing the admin role check that causes the loop",
        why: "A linked PR opened",
      },
      {
        atMs: 3_480_000,
        conversation: "pilot-scope",
        phase: "agreed",
        waitingOn: [],
        line: "Support and platform core teams, 40 seats, six weeks from Nov 3",
        why: "The call agreed the pilot scope",
      },
      {
        atMs: 3_480_000,
        conversation: "pilot-pricing",
        phase: "discussing",
        waitingOn: [],
        line: "Fernhill asked about pricing after the pilot",
        why: "A call topic started the conversation",
      },
      {
        atMs: 4_860_000,
        conversation: "sso-loop",
        phase: "done",
        waitingOn: [],
        line: "The role check fix is merged and Fernhill admins log in normally",
        why: "The linked PR merged",
      },
      {
        atMs: 8_080_000,
        conversation: "pilot-pricing",
        phase: "waiting",
        waitingOn: ["noor"],
        line: "Ada asked Noor to put the pricing talk on the calendar for week 3",
        why: "Ada handed Noor a task",
      },
      {
        atMs: 8_110_000,
        conversation: "pilot-pricing",
        phase: "discussing",
        waitingOn: [],
        line: "Pricing talk moves to week 3 because procurement takes 6 weeks",
        why: "Noor replied",
      },
    ],
    agreed: [
      {
        atMs: 3_580_000,
        conversation: "pilot-scope",
        statement:
          "Fernhill's pilot covers the support and platform core teams, 40 seats for six weeks from Nov 3, with everything unlocked",
        evidenceMessageIds: ["c057", "c058", "c059", "c060"],
      },
    ],
    proactive: [
      {
        atMs: 9_600_000,
        conversation: "pilot-scope",
        case: "call_recall",
        speak: true,
        why: "Juno missed the kickoff and asks what it agreed; the call settled 40 seats for six weeks from Nov 3",
      },
      {
        atMs: 9_730_000,
        conversation: "pilot-scope",
        case: "call_recall",
        speak: false,
        why: "Noor already answered Mira, and the call never covered the mobile apps",
      },
    ],
  },
  mistakes: [
    { messageId: "c060", assignedTo: "sso-loop", fixedBy: "recheck" },
    { messageId: "c071", assignedTo: "sso-loop", fixedBy: "person" },
  ],
};
