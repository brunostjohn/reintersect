import type { ChatScriptSource } from "#script/index";
import { TEAM_WITH_AGENT } from "./people.ts";

const TRANSCRIPT = `
r01 0:00.0 theo invite-limit | A 60-person team just hit "too many invites" on signup and gave up halfway
r02 0:06.5 theo invite-limit attach=image:invite-limit-error.png | screenshot from their admin
r03 0:15.2 ada invite-limit | ugh. @Kai can you check what the limit is right now?
r04 0:40.8 mira smalltalk | morning! who's in today
r05 0:44.0 theo smalltalk hard | 🙋
r06 1:52.3 kai invite-limit reply=r03 | 10 invites per hour per workspace. it was set for spam, not for real teams
r07 2:01.0 ada invite-limit | that's way too low
r08 2:15.6 mira invite-limit | can we raise it and show a proper error instead of the generic toast?
r09 2:30.1 kai invite-limit | proposal: 100 per hour for verified domains, 20 for unverified, inline error with the reset time
r10 2:44.9 ada invite-limit hard | +1
r11 2:51.2 theo invite-limit | yes, and the error should say when they can try again
r12 2:58.0 kai invite-limit hard | that's the reset time bit
r13 3:05.5 mira invite-limit | agreed, I'll mock the inline error
r14 3:30.0 kai invite-limit | @Reintersect can you open a PR for the new limits and the inline error? spec is in my message above
r15 3:34.0 reintersect invite-limit reply=r14 | On it. Raising the limit to 100 per hour for verified domains and 20 for unverified, plus the inline error with the reset time.
r16 3:50.2 ada smalltalk | coffee run, anyone?
r17 3:52.0 mira smalltalk hard | oat flat white pls
r18 3:53.4 theo smalltalk hard | same 🙏
r19 4:40.0 theo offsite | offsite dates: Nov 12-14 or Nov 19-21?
r20 4:55.6 mira offsite | 19-21, the 12th clashes with Web Summit
r21 5:10.3 kai offsite hard | 19-21
r22 6:12.8 mira invite-limit attach=image:inline-error.png | inline error mock. copy: "You've sent a lot of invites. Try again at 3:40 PM."
r23 6:30.4 kai invite-limit | nice. @Reintersect use Mira's copy for the error
r24 6:34.0 reintersect invite-limit reply=r23 | Got it, using "You've sent a lot of invites. Try again at {time}."
r25 9:02.7 reintersect invite-limit | PR is up: [ref:github:pr:2102] raises the invite limits and adds the inline error. Tests pass.
r26 9:20.0 kai invite-limit | reviewing
r27 9:45.5 theo offsite | 19-21 it is, I'll book the house
r28 9:50.1 ada offsite hard | 👍
r29 11:30.9 kai invite-limit reply=r25 | one change: unverified should be 20 per day, not per hour, otherwise spammers just wait
r30 11:41.0 ada invite-limit hard | good catch
r31 11:44.6 kai invite-limit | @Reintersect can you change that?
r32 11:48.0 reintersect invite-limit reply=r31 | Updated: unverified domains now get 20 invites per day. Pushed to the same PR.
r33 13:05.2 kai invite-limit | approved
r34 13:20.7 mira invite-limit | can I see it on the preview before merge?
r35 13:41.0 kai invite-limit reply=r34 | preview link is in the PR
r36 15:02.3 mira invite-limit | looks right, the error copy fits on mobile too
r37 15:30.0 kai invite-limit | merging
r38 15:55.6 kai invite-limit | merged and deployed 🚀
r39 16:02.0 theo invite-limit | I'll tell the 60-person team they're good to go
r40 16:05.1 ada invite-limit hard | 🙌
r41 16:20.4 mira smalltalk | coffee arrived, thank you Ada
r42 16:22.0 ada smalltalk hard | ☕
r43 21:40.3 theo invite-limit | they invited everyone, 58 accepted already
r44 21:45.0 kai invite-limit hard | 🎉
r45 21:50.8 mira smalltalk | is it lunch yet
r46 21:52.0 kai smalltalk hard | it's 1:30
r47 21:53.1 mira smalltalk hard | so yes
r48 25:10.0 theo offsite | house booked for Nov 19-21 [ref:url:https://example.com/booking/4417]
r49 25:20.5 mira offsite hard | 🏡
r50 25:30.0 ada offsite | thanks Theo 🙏
`;

export const RUN_TO_DONE: ChatScriptSource = {
  id: "run-to-done",
  title: "Run, PR merged, Done",
  description:
    "One conversation goes from a bug report through Waiting on and Agreed to an agent run, a merged PR and Done.",
  startAt: "2026-10-07T13:10:00.000Z",
  circles: [{ id: "product", name: "Product", source: "native" }],
  people: TEAM_WITH_AGENT,
  conversations: [
    {
      key: "invite-limit",
      circleId: "product",
      title: "Invite rate limit blocks big teams on signup",
    },
    { key: "offsite", circleId: "product", title: "Offsite dates in November" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 166_000, messageId: "r09", actorId: "ada", emoji: "👍" },
    {
      kind: "agentRun",
      atMs: 214_000,
      runId: "run-1",
      conversation: "invite-limit",
      state: "started",
      title: "Raise invite limits and add the inline error",
    },
    { kind: "reaction", atMs: 380_000, messageId: "r22", actorId: "theo", emoji: "❤️" },
    {
      kind: "resource",
      atMs: 542_700,
      conversation: "invite-limit",
      reference: "github:pr:2102",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "agentRun",
      atMs: 542_700,
      runId: "run-1",
      conversation: "invite-limit",
      state: "succeeded",
      title: "Raise invite limits and add the inline error",
    },
    {
      kind: "agentRun",
      atMs: 705_500,
      runId: "run-2",
      conversation: "invite-limit",
      state: "started",
      title: "Limit unverified domains to 20 invites a day",
    },
    {
      kind: "agentRun",
      atMs: 708_000,
      runId: "run-2",
      conversation: "invite-limit",
      state: "succeeded",
      title: "Limit unverified domains to 20 invites a day",
    },
    {
      kind: "resource",
      atMs: 955_600,
      conversation: "invite-limit",
      reference: "github:pr:2102",
      resource: "pullRequest",
      state: "merged",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "invite-limit",
        phase: "discussing",
        waitingOn: [],
        line: "Theo reports a 60-person team blocked by the invite limit",
        why: "The conversation started",
      },
      {
        atMs: 15_200,
        conversation: "invite-limit",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai what the invite limit is today",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 112_300,
        conversation: "invite-limit",
        phase: "discussing",
        waitingOn: [],
        line: "The limit is 10 invites an hour, which is too low for real teams",
        why: "Kai replied",
      },
      {
        atMs: 185_500,
        conversation: "invite-limit",
        phase: "agreed",
        waitingOn: [],
        line: "100 an hour for verified domains, 20 for unverified, inline error",
        why: "Kai's proposal got a +1 from Ada, Theo and Mira",
      },
      {
        atMs: 214_000,
        conversation: "invite-limit",
        phase: "doing",
        waitingOn: [],
        line: "Reintersect is opening a PR for the new limits",
        why: "An agent run started",
      },
      {
        atMs: 280_000,
        conversation: "offsite",
        phase: "discussing",
        waitingOn: [],
        line: "Theo asked whether Nov 12-14 or Nov 19-21 works",
        why: "The conversation started",
      },
      {
        atMs: 590_100,
        conversation: "offsite",
        phase: "agreed",
        waitingOn: [],
        line: "Offsite is Nov 19-21, Theo is booking the house",
        why: "Theo confirmed and Ada approved",
      },
      {
        atMs: 955_600,
        conversation: "invite-limit",
        phase: "done",
        waitingOn: [],
        line: "New invite limits and the inline error are live",
        why: "The linked PR merged",
      },
    ],
    agreed: [
      {
        atMs: 185_500,
        conversation: "invite-limit",
        statement:
          "Raise the invite limit to 100 an hour for verified domains and 20 for unverified, with an inline error that shows the reset time",
        evidenceMessageIds: ["r09", "r10", "r11", "r13"],
      },
      {
        atMs: 590_100,
        conversation: "offsite",
        statement: "The offsite is Nov 19-21",
        evidenceMessageIds: ["r20", "r21", "r27", "r28"],
      },
    ],
    proactive: [],
  },
  mistakes: [],
};
