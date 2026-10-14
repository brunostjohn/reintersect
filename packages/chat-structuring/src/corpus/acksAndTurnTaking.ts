import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
a01 0:00.0 ada reactions-migration | @Kai can we ship the reactions migration tonight?
a02 0:04.2 mira welcome-email | @Theo can you read the welcome email copy before 5?
a03 0:07.8 kai reactions-migration hard | yep
a04 0:09.1 theo welcome-email hard | yes!
a05 0:12.6 kai reactions-migration | backfill is about 2 min on the prod snapshot
a06 0:14.0 juno flaky-e2e | composer e2e failed again on CI, third time today
a07 0:16.3 ada reactions-migration hard | 👍
a08 0:18.9 theo welcome-email hard | link?
a09 0:21.0 mira welcome-email reply=a08 | in the emails doc, second tab
a10 0:23.7 kai flaky-e2e | same one? the slash menu enter test?
a11 0:25.2 juno flaky-e2e hard | yeah
a12 0:27.8 ada standup-time | proposal: standup moves to 9:30 from Monday. 9 is brutal for Mira
a13 0:30.1 mira standup-time hard | 🙏
a14 0:31.5 theo welcome-email hard | on it
a15 0:33.9 kai standup-time hard | +1
a16 0:36.2 juno flaky-e2e | it's the menu close race again I think
a17 0:38.0 kai flaky-e2e hard | probably
a18 0:41.7 theo standup-time hard | works for me
a19 0:44.4 juno smalltalk | anyone know if the office wifi is down or just me
a20 0:46.0 mira smalltalk hard | just you 😅
a21 0:49.3 kai reactions-migration | @Ada want me to post in ops before I run it?
a22 0:52.8 ada reactions-migration hard | yes please
a23 0:55.0 juno flaky-e2e | going to assert the menu is hidden before the next click
a24 0:57.6 kai flaky-e2e hard | sounds good
a25 1:01.2 theo welcome-email | first line is great. "your team, untangled" 👌
a26 1:04.9 theo welcome-email | second para is long, cut the bit about Slack import?
a27 1:07.3 mira welcome-email hard | fair
a28 1:09.8 ada standup-time | ok, 9:30 from Monday then
a29 1:11.0 juno standup-time hard | 👍
a30 1:14.5 mira welcome-email | cut it. also moved the button up
a31 1:20.2 theo welcome-email hard | perfect
a32 1:25.6 juno smalltalk hard | wifi back
a33 1:31.0 kai reactions-migration | posted in ops. running it at 8 tonight
a34 1:33.4 ada reactions-migration hard | thanks
a35 1:39.9 juno flaky-e2e | PR up [ref:github:pr:2091]
a36 1:42.1 kai flaky-e2e hard | looking
a37 1:47.5 mira smalltalk | ok who ate my leftover pizza
a38 1:49.0 theo smalltalk hard | not me
a39 1:50.2 kai smalltalk hard | 👀
a40 1:58.8 kai flaky-e2e reply=a35 | lgtm, one nit on the timeout
a41 2:03.3 juno flaky-e2e hard | fixed
a42 2:06.0 kai flaky-e2e hard | ✅
a43 2:40.7 mira welcome-email | @Ada one last look? then I'll schedule it
a44 2:58.2 ada welcome-email hard | looks good
a45 3:01.0 mira welcome-email hard | scheduling
a46 3:20.4 ada smalltalk | heading out, back at 7
a47 3:22.0 kai smalltalk hard | 👋
a48 3:30.9 juno flaky-e2e | merged, rerunning CI on main
a49 4:15.6 juno flaky-e2e | green twice in a row
a50 4:17.0 kai flaky-e2e hard | 🎉
a51 3:30:00 kai reactions-migration | running the migration now
a52 3:32:10 kai reactions-migration | backfill done, 1m48s
a53 3:32:40 ada reactions-migration hard | 🙌
a54 3:33:05 kai reactions-migration | reactions look right on prod, spot checked 3 circles
a55 3:33:30 juno smalltalk | anyone watching the match
a56 3:33:50 theo smalltalk hard | yes 😭
a57 3:34:20 ada reactions-migration | nice work. call it done?
a58 3:34:41 kai reactions-migration hard | done
a59 3:35:02 mira welcome-email | welcome email went out to the first 40 signups, 2 replies already
a60 3:35:30 theo welcome-email hard | 👏
`;

export const ACKS_AND_TURN_TAKING: ChatScriptSource = {
  id: "acks-and-turn-taking",
  title: "Acks and turn-taking",
  description:
    "Short replies whose conversation depends only on who was asked and when, across four threads.",
  startAt: "2026-10-06T16:30:00.000Z",
  circles: [{ id: "eng", name: "Engineering", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    {
      key: "reactions-migration",
      circleId: "eng",
      title: "Shipping the reactions migration tonight",
    },
    { key: "welcome-email", circleId: "eng", title: "Welcome email copy review" },
    { key: "standup-time", circleId: "eng", title: "Moving standup to 9:30" },
    { key: "flaky-e2e", circleId: "eng", title: "Flaky composer e2e on CI" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 5000, messageId: "a02", actorId: "theo", emoji: "👍" },
    { kind: "reaction", atMs: 29_000, messageId: "a12", actorId: "juno", emoji: "👍" },
    {
      kind: "resource",
      atMs: 99_900,
      conversation: "flaky-e2e",
      reference: "github:pr:2091",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 210_900,
      conversation: "flaky-e2e",
      reference: "github:pr:2091",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 12_600_000,
      conversation: "reactions-migration",
      reference: "linear:REI-412",
      resource: "linear",
      state: "in_progress",
    },
    {
      kind: "resource",
      atMs: 12_881_000,
      conversation: "reactions-migration",
      reference: "linear:REI-412",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "reactions-migration",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai to ship the reactions migration tonight",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 4200,
        conversation: "welcome-email",
        phase: "waiting",
        waitingOn: ["theo"],
        line: "Mira asked Theo to read the welcome email before 5",
        why: "Mira asked Theo a direct question",
      },
      {
        atMs: 5000,
        conversation: "welcome-email",
        phase: "discussing",
        waitingOn: [],
        line: "Theo is reading the welcome email",
        why: "Theo reacted",
      },
      {
        atMs: 7800,
        conversation: "reactions-migration",
        phase: "discussing",
        waitingOn: [],
        line: "Kai can ship the migration tonight",
        why: "Kai replied",
      },
      {
        atMs: 49_300,
        conversation: "reactions-migration",
        phase: "waiting",
        waitingOn: ["ada"],
        line: "Kai asked Ada whether to post in ops first",
        why: "Kai asked Ada a direct question",
      },
      {
        atMs: 52_800,
        conversation: "reactions-migration",
        phase: "discussing",
        waitingOn: [],
        line: "Kai posts in ops, then runs the migration at 8",
        why: "Ada replied",
      },
      {
        atMs: 71_000,
        conversation: "standup-time",
        phase: "agreed",
        waitingOn: [],
        line: "Standup moves to 9:30 from Monday",
        why: "Ada's proposal got a +1 from Kai, Theo and Juno",
      },
      {
        atMs: 99_900,
        conversation: "flaky-e2e",
        phase: "doing",
        waitingOn: [],
        line: "Juno opened a PR that waits for the menu to close",
        why: "A linked PR opened",
      },
      {
        atMs: 160_700,
        conversation: "welcome-email",
        phase: "waiting",
        waitingOn: ["ada"],
        line: "Mira asked Ada for a last look before scheduling",
        why: "Mira asked Ada a direct question",
      },
      {
        atMs: 181_000,
        conversation: "welcome-email",
        phase: "agreed",
        waitingOn: [],
        line: "Welcome email ships without the Slack import paragraph",
        why: "Ada approved and Mira is scheduling it",
      },
      {
        atMs: 210_900,
        conversation: "flaky-e2e",
        phase: "done",
        waitingOn: [],
        line: "Juno's fix merged and CI is green on main",
        why: "The linked PR merged",
      },
      {
        atMs: 12_600_000,
        conversation: "reactions-migration",
        phase: "doing",
        waitingOn: [],
        line: "Kai is running the reactions migration",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 12_881_000,
        conversation: "reactions-migration",
        phase: "done",
        waitingOn: [],
        line: "Migration ran in 1m48s and reactions look right on prod",
        why: "The linked Linear issue is done",
      },
    ],
    agreed: [
      {
        atMs: 71_000,
        conversation: "standup-time",
        statement: "Standup moves to 9:30 from Monday",
        evidenceMessageIds: ["a12", "a15", "a18", "a28"],
      },
      {
        atMs: 181_000,
        conversation: "welcome-email",
        statement:
          "The welcome email ships with the Slack import paragraph cut and the button moved up",
        evidenceMessageIds: ["a26", "a30", "a31", "a44"],
      },
    ],
    proactive: [],
  },
  mistakes: [],
};
