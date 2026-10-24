import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
q001 0:00:00 juno smalltalk | morning all
q002 0:00:30 mira smalltalk hard | morning ☕
q003 0:02:00 theo e2e-flake | the e2e job on main keeps timing out on the login step, third time today
q004 0:02:20 theo e2e-flake | anyone know how to fix this?
q005 0:02:50 theo e2e-flake | @Kai
q006 0:04:10 mira e2e-flake | saw it yesterday too, it passed on a retry
q007 0:09:30 kai e2e-flake reply=q004 | the login fixture waits for a toast we removed last week. I'll push a fix
q008 0:10:05 theo e2e-flake hard | 🙏
q009 0:15:00 ada settings-page | anyone can join the settings page review at 4, it's in the big room
q010 0:16:30 ada settings-page | design is in the figma file, the notifications section is still rough
q011 0:20:00 mira settings-page | does anyone have the latest figma link? the one in the doc is stale
q012 0:22:10 juno settings-page | [ref:url:https://example.com/figma/settings-v4]
q013 0:30:00 kai settings-page | someone left the staging flag for the new settings page on, beta users can see it
q014 0:31:00 ada settings-page | turning it off now
q015 0:40:00 ada settings-page | any ideas why the settings page renders twice in dev?
q016 0:41:20 juno settings-page | strict mode, it mounts everything twice in dev on purpose
q017 0:41:50 ada settings-page hard | ah right, thanks
q018 0:45:00 kai smalltalk | lunch at 1?
q019 0:45:30 juno smalltalk hard | 👍
q020 0:50:00 theo ci-shards | does anyone know how the playwright shards get split? shard 3 always takes twice as long as the others
q021 0:51:10 mira ci-shards | no idea, I've never touched the ci config
q022 2:55:00 kai ci-shards reply=q020 | missed this, sorry. it splits by file count, not duration. I set it up in august, switching to duration is a one line change
q023 2:55:40 theo ci-shards hard | 🙏
q024 3:00:00 ada settings-page | anyone know where the settings page copy lives?
q025 3:00:50 juno settings-page reply=q024 | packages/copy, settings.json
q026 3:01:10 ada settings-page hard | ty
`;

export const ROOM_QUESTIONS: ChatScriptSource = {
  id: "room-questions",
  title: "Questions to the room",
  description:
    "A question to the room turns into Waiting on Kai once Theo pings him, two more wait for an answer until someone reacts or answers, an invitation and a statement that only mention anyone or someone wait on nobody, and a CI question waits two hours for the one person who knows.",
  startAt: "2026-10-08T09:30:00.000Z",
  circles: [{ id: "web", name: "Web", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    { key: "e2e-flake", circleId: "web", title: "E2E login step timing out on main" },
    { key: "settings-page", circleId: "web", title: "Settings page review and dev issues" },
    { key: "ci-shards", circleId: "web", title: "Playwright shards split unevenly" },
  ],
  transcript: TRANSCRIPT,
  events: [{ kind: "reaction", atMs: 1_260_000, messageId: "q011", actorId: "juno", emoji: "👀" }],
  expectations: {
    status: [
      {
        atMs: 140_000,
        conversation: "e2e-flake",
        phase: "waiting",
        waitingOn: [],
        line: "Theo asked the room how to fix the e2e login timeout on main",
        why: "Theo asked the room and nobody has answered yet",
      },
      {
        atMs: 170_000,
        conversation: "e2e-flake",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Theo pinged Kai about the e2e login timeout on main",
        why: "Theo pinged Kai right after asking",
      },
      {
        atMs: 250_000,
        conversation: "e2e-flake",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Mira saw the same timeout and Kai hasn't answered yet",
        why: "Mira added context but Kai hasn't answered",
      },
      {
        atMs: 570_000,
        conversation: "e2e-flake",
        phase: "discussing",
        waitingOn: [],
        line: "A removed toast breaks the e2e login fixture and Kai is pushing a fix",
        why: "Kai replied",
      },
      {
        atMs: 900_000,
        conversation: "settings-page",
        phase: "discussing",
        waitingOn: [],
        line: "Ada invited everyone to the settings page review at 4",
        why: "An invitation to the room asks nothing",
      },
      {
        atMs: 1_200_000,
        conversation: "settings-page",
        phase: "waiting",
        waitingOn: [],
        line: "Mira asked the room for the latest settings page Figma link",
        why: "Mira asked the room and nobody has answered yet",
      },
      {
        atMs: 1_260_000,
        conversation: "settings-page",
        phase: "discussing",
        waitingOn: [],
        line: "Juno is finding the latest settings page Figma link",
        why: "Juno reacted to Mira's question",
      },
      {
        atMs: 1_800_000,
        conversation: "settings-page",
        phase: "discussing",
        waitingOn: [],
        line: "Kai spotted the settings page staging flag left on for beta users",
        why: "A statement about someone asks the room nothing",
      },
      {
        atMs: 2_400_000,
        conversation: "settings-page",
        phase: "waiting",
        waitingOn: [],
        line: "Ada asked the room why the settings page renders twice in dev",
        why: "Ada asked the room and nobody has answered yet",
      },
      {
        atMs: 2_480_000,
        conversation: "settings-page",
        phase: "discussing",
        waitingOn: [],
        line: "The double render in dev is strict mode, on purpose",
        why: "Juno answered Ada's question",
      },
    ],
    agreed: [],
    proactive: [
      {
        atMs: 10_200_000,
        conversation: "ci-shards",
        case: "who_knows",
        speak: true,
        why: "Nobody answered Theo's room question about the shard split for two hours, and Kai set up the CI config",
      },
      {
        atMs: 10_850_000,
        conversation: "settings-page",
        case: "who_knows",
        speak: false,
        why: "Juno answered Ada's room question within a minute",
      },
    ],
  },
  mistakes: [],
};
