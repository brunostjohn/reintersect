import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
g001 0:00.0 mira onboarding-shots attach=image:onboarding-1-welcome.png attach=image:onboarding-2-workspace.png attach=image:onboarding-3-invite.png attach=image:onboarding-4-connect.png attach=image:onboarding-5-done.png | new mobile onboarding, all 5 screens on an iphone 15. be brutal
g002 0:21.4 juno export-crash attach=image:export-error-toast.png | csv export is dying for big circles again, Larkspur hit it twice this morning
g003 0:35.0 ada onboarding-shots reply=g001 | screen 3 feels crowded, the invite field and the skip link fight each other
g004 0:48.2 kai export-crash | how big is big
g005 1:02.9 juno export-crash reply=g004 | 48k replies, 214 members
g006 1:10.0 theo onboarding-shots | love 1 and 5. 2 has two primary buttons?
g007 1:25.5 mira onboarding-shots reply=g006 | the second one is supposed to be ghost, export bug in figma, will fix
g008 1:40.1 juno export-crash attach=video:export-crash-repro.mov | repro on staging with a copy of their data
g009 1:52.0 kai export-crash hard | watching
g010 2:05.3 ada smalltalk attach=image:biscuit-on-keyboard.jpg | biscuit has decided she works here now
g011 2:12.0 theo smalltalk hard | she's management now
g012 2:15.8 mira smalltalk | 😭 the paws
g013 2:30.4 kai export-crash | dies at the same row every time?
g014 2:44.9 juno export-crash | yes, full trace from sentry: TypeError: Cannot read properties of undefined (reading 'displayName') at formatAuthor (apps/backend/src/export/csv/rows.ts:88:31) at Array.map (<anonymous>) at buildRows (apps/backend/src/export/csv/rows.ts:142:18) at Object.exportCircle (apps/backend/src/export/csv/index.ts:57:22) at runExport (apps/background-jobs/src/jobs/exportCircle.ts:41:9) at process.processTicksAndRejections (node:internal/process/task_queues:95:5). job=export-circle attempt=3/3 circle=cir_8f2kq org=org_3nd9 rows=48211 heap=1.9GB elapsed=94.2s. attempt 1 failed with the same TypeError after 31.0s at rows.ts:88, attempt 2 failed with the same TypeError after 30.7s at rows.ts:88. breadcrumbs: fetched 48211 replies in 12 pages, fetched 214 members, fetched 0 deleted members (cache miss), opened csv stream, wrote 31877 rows, crashed on reply rep_9xk2 whose author was removed from the workspace on 2026-09-30. no retry left, job marked failed, user saw the generic "Export failed" toast
g015 3:10.0 kai export-crash | rows.ts:88, formatAuthor on a deleted member. we never handle an author that points at nobody
g016 3:22.7 juno export-crash hard | yep that's it
g017 3:40.3 mira onboarding-shots attach=image:onboarding-3-invite-v2.png | screen 3 with skip moved under the field
g018 3:55.0 ada onboarding-shots reply=g017 | much better
g019 4:10.2 theo board-deck attach=file:q3-board-deck-v1.pdf | board deck v1 for thursday. numbers are from the dashboard as of monday
g020 4:25.6 ada board-deck | thanks, reading after this call
g021 4:40.0 juno export-crash attach=file:export-sample-48k.csv | sample of their export up to the crash, row 31878 is the deleted author
g022 4:58.4 kai export-crash reply=g021 | 👀
g023 5:15.0 mira onboarding-shots | dark mode versions incoming
g024 5:32.1 mira onboarding-shots attach=image:onboarding-1-dark.png attach=image:onboarding-2-dark.png attach=image:onboarding-3-dark.png |
g025 5:40.0 theo onboarding-shots hard | 😍
g026 6:05.3 kai export-crash | fix is easy, fall back to "Former member" like the web does. writing it now
g027 6:20.0 juno export-crash hard | ty
g028 6:41.7 ada onboarding-shots reply=g024 | dark screen 2, the illustration is muddy. can we lift the background a notch
g029 7:00.0 mira onboarding-shots hard | yes
g030 7:30.2 juno export-crash reply=g026 hard attach=gif:mind-blown.gif |
g031 7:42.0 theo smalltalk hard | lol
g032 30:05.0 ada board-deck | read v1. slide 4 says ARR 412k, the metrics csv says 409k. which one is right?
g033 30:20.4 ada board-deck attach=image:slide-4-arr.png attach=image:metrics-csv-arr.png | side by side
g034 30:41.0 theo board-deck | ugh. csv is the source of truth, the dashboard still counts an invoice we refunded
g035 31:02.6 theo board-deck attach=file:q3-metrics.csv | numbers
g036 31:15.0 ada board-deck hard | ok 409 then
g037 31:40.2 mira board-deck | can i get the raw chart data? the growth chart on slide 6 is a screenshot and it's blurry on the projector
g038 32:05.8 theo board-deck reply=g037 attach=file:q3-growth-chart-data.csv | here
g039 32:30.0 mira board-deck attach=image:slide-6-growth-v2.png attach=image:slide-7-retention-v2.png attach=image:slide-8-burn-v2.png | rebuilt 6, 7 and 8 as vectors
g040 32:48.5 ada board-deck hard | 🔥
g041 33:30.0 kai export-crash | PR up [ref:github:pr:2131], deleted authors export as "Former member" and the job streams rows so memory stays flat
g042 33:52.1 juno export-crash reply=g041 | reviewing
g043 34:10.7 ada board-deck attach=doc:board-memo-draft.md | pasted the memo draft as a doc, it's long. the ask is on page 2
g044 34:40.0 theo board-deck reply=g043 | reading
g045 35:22.4 mira smalltalk | is anyone else's figma crawling today
g046 35:30.0 kai smalltalk hard | always
g047 36:05.2 juno export-crash | @Kai one nit, the csv header still says "Author email" for former members, can we blank it
g048 36:40.9 kai export-crash reply=g047 | done, pushed
g049 37:10.0 theo board-deck | memo is great. one thing: "default alive" on page 1 is a bit cute for this board
g050 37:35.6 ada board-deck reply=g049 | fair, i'll say "18 months of runway at current burn"
g051 37:50.0 theo board-deck hard | 👍
g052 38:30.4 mira release-video attach=video:agents-release-v3.mp4 | agents release video v3. 1:52, still long
g053 38:58.0 kai release-video | the run section at 0:40 drags, can we speed it 2x
g054 39:20.6 juno release-video | and the cursor jumps at 1:05
g055 39:45.0 mira release-video hard | noted both
g056 40:10.3 juno export-crash | approved [ref:github:pr:2131]
g057 40:22.0 kai export-crash hard | merging
g058 40:55.0 theo smalltalk | biscuit update pls
g059 41:20.8 ada smalltalk attach=image:biscuit-asleep.jpg |
g060 41:30.0 mira smalltalk hard | 🥹
g061 1:10:05 kai export-crash | deployed. @Juno can you rerun Larkspur's export
g062 1:12:40 juno export-crash attach=file:larkspur-export-full.csv | full export, 48211 rows, no crash 🎉
g063 1:13:02 kai export-crash hard | 🙌
g064 1:14:30 juno export-crash attach=doc:export-limits-spec.md | while we're here, pasted the export limits spec we never finished. the 50k cap section needs a decision
g065 1:15:20 kai export-crash reply=g064 | let's do that in its own thread next week, this one's done
g066 1:16:00 juno export-crash hard | fair
g067 1:20:12 mira onboarding-shots attach=image:onboarding-2-dark-v2.png | lifted the background on dark 2
g068 1:20:40 ada onboarding-shots hard | yes!!
g069 1:21:15 mira onboarding-shots attach=video:onboarding-flow-walkthrough.mov | full flow as a screen recording, light mode, with the new screen 3
g070 1:22:30 theo onboarding-shots reply=g069 | the transition from 4 to 5 is lovely
g071 1:23:05 kai onboarding-shots | small one: on screen 4 the slack logo is the old one
g072 1:23:40 mira onboarding-shots reply=g071 attach=image:onboarding-4-connect-v2.png | fixed
g073 1:24:10 ada onboarding-shots | ok i'm happy. ship it in 2.14?
g074 1:24:30 theo onboarding-shots hard | +1
g075 1:24:41 kai onboarding-shots hard | yep
g076 1:25:02 mira onboarding-shots hard | on it
g077 1:30:15 juno smalltalk | lunch? i'm thinking dumplings
g078 1:30:30 theo smalltalk hard | in
g079 1:30:38 kai smalltalk hard | in 🥟
g080 1:31:00 mira smalltalk | bring me back the chili ones pls
g081 1:31:10 juno smalltalk hard | 🫡
g082 2:40:05 mira release-video attach=video:agents-release-v4.mp4 | v4: run section at 2x, cursor fixed, 1:31 now
g083 2:40:50 kai release-video reply=g082 | so much better
g084 2:41:20 mira release-video attach=image:thumb-a.png attach=image:thumb-b.png attach=image:thumb-c.png | thumbnail options, a b or c
g085 2:41:55 juno release-video | b
g086 2:42:05 kai release-video hard | b
g087 2:42:30 ada release-video | c tbh, the agent card reads at small size
g088 2:43:10 mira release-video reply=g087 | hmm ok c is growing on me
g089 2:43:40 juno release-video hard attach=gif:shrug.gif |
g090 2:45:12 theo board-deck attach=file:q3-board-deck-v2.pdf | deck v2: ARR fixed to 409k, mira's vector charts in, memo linked on the last slide
g091 2:45:40 ada board-deck reply=g090 | reading
g092 2:47:02 ada smalltalk hard attach=gif:coffee-refill.gif |
g093 2:50:30 ada board-deck | v2 is good. @Theo can you double check the burn number on slide 8, it changed between v1 and v2 and i don't know why
g094 2:51:10 mira smalltalk | dumplings were elite btw
g095 2:51:20 juno smalltalk hard | told you
g096 2:58:40 theo board-deck reply=g093 | v1 had september payroll missing. v2 is right, 61k a month
g097 2:59:05 ada board-deck hard | perfect, thanks
g098 3:00:10 ada board-deck | sending v2 to the board tonight then
g099 3:00:30 theo board-deck hard | 👍
g100 3:30:05 mira release-video attach=video:agents-release-final.mp4 attach=image:thumb-c-final.png | final cut plus thumbnail c. uploading it unlisted for review
g101 3:30:40 kai release-video | 🚢
g102 3:31:15 juno release-video | can we get a 15s cut for socials too?
g103 3:31:50 mira release-video reply=g102 | yes, tomorrow
g104 3:33:00 theo smalltalk attach=image:sunset-from-office.jpg | the view right now
g105 3:33:20 ada smalltalk hard | wow
g106 3:34:00 kai export-crash | Larkspur confirmed their export worked, closing this out [ref:linear:REI-452]
g107 3:34:20 juno export-crash hard | 🎉
g108 3:36:00 mira onboarding-shots | onboarding screens are in the 2.14 build, testflight tonight
g109 3:36:20 ada onboarding-shots hard | 🙌
g110 3:40:00 juno smalltalk | ok i'm out, see you tomorrow
g111 3:40:10 kai smalltalk hard | 👋
`;

export const LONG_PASTE_AND_GALLERY: ChatScriptSource = {
  id: "long-paste-and-gallery",
  title: "Long paste and gallery",
  description:
    "Screenshot galleries, screen recordings, CSVs, PDFs, pasted docs, GIFs and a long stack trace across four conversations.",
  startAt: "2026-10-07T09:12:00.000Z",
  circles: [{ id: "design", name: "Design and product", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    { key: "onboarding-shots", circleId: "design", title: "Mobile onboarding screenshots review" },
    { key: "export-crash", circleId: "design", title: "CSV export crashes on large circles" },
    { key: "board-deck", circleId: "design", title: "Q3 board deck numbers" },
    { key: "release-video", circleId: "design", title: "Agents release video edit" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 30_000, messageId: "g001", actorId: "kai", emoji: "❤️" },
    {
      kind: "edit",
      atMs: 55_000,
      messageId: "g004",
      text: "how big is big? replies or members",
    },
    { kind: "reaction", atMs: 130_000, messageId: "g010", actorId: "juno", emoji: "😍" },
    { kind: "reaction", atMs: 170_000, messageId: "g014", actorId: "kai", emoji: "😬" },
    {
      kind: "correction",
      atMs: 1_900_000,
      actorId: "ada",
      correction: { action: "move", messageId: "g033", to: "board-deck" },
    },
    { kind: "reaction", atMs: 1_975_000, messageId: "g039", actorId: "theo", emoji: "🔥" },
    {
      kind: "resource",
      atMs: 2_010_000,
      conversation: "export-crash",
      reference: "github:pr:2131",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 2_422_000,
      conversation: "export-crash",
      reference: "github:pr:2131",
      resource: "pullRequest",
      state: "merged",
    },
    { kind: "reaction", atMs: 4_380_000, messageId: "g062", actorId: "ada", emoji: "🎉" },
    { kind: "reaction", atMs: 9_690_000, messageId: "g084", actorId: "theo", emoji: "👀" },
    {
      kind: "resource",
      atMs: 12_840_000,
      conversation: "export-crash",
      reference: "linear:REI-452",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 2_010_000,
        conversation: "export-crash",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened a fix so deleted authors export as Former member",
        why: "A linked PR opened",
      },
      {
        atMs: 2_422_000,
        conversation: "export-crash",
        phase: "done",
        waitingOn: [],
        line: "Kai's fix for deleted authors in the CSV export merged",
        why: "The linked PR merged",
      },
      {
        atMs: 5_102_000,
        conversation: "onboarding-shots",
        phase: "agreed",
        waitingOn: [],
        line: "New mobile onboarding ships in 2.14 with the reworked screen 3",
        why: "Ada asked to ship it and Theo, Kai and Mira agreed",
      },
      {
        atMs: 10_230_000,
        conversation: "board-deck",
        phase: "waiting",
        waitingOn: ["theo"],
        line: "Ada asked Theo why the burn number changed between v1 and v2",
        why: "Ada asked Theo a direct question",
      },
      {
        atMs: 10_720_000,
        conversation: "board-deck",
        phase: "discussing",
        waitingOn: [],
        line: "v1 missed September payroll, burn is 61k a month",
        why: "Theo replied",
      },
      {
        atMs: 10_830_000,
        conversation: "board-deck",
        phase: "agreed",
        waitingOn: [],
        line: "Deck v2 goes to the board tonight",
        why: "Ada said she would send v2 and Theo agreed",
      },
    ],
    agreed: [
      {
        atMs: 5_102_000,
        conversation: "onboarding-shots",
        statement:
          "The new mobile onboarding ships in 2.14 with the reworked screen 3 and the dark mode fixes",
        evidenceMessageIds: ["g073", "g074", "g075", "g076"],
      },
      {
        atMs: 10_830_000,
        conversation: "board-deck",
        statement: "Deck v2, with ARR at 409k and burn at 61k a month, goes to the board tonight",
        evidenceMessageIds: ["g096", "g097", "g098", "g099"],
      },
    ],
    proactive: [],
  },
  mistakes: [
    { messageId: "g024", assignedTo: "smalltalk", fixedBy: "recheck" },
    { messageId: "g033", assignedTo: "onboarding-shots", fixedBy: "person" },
  ],
};
