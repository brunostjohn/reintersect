import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildExportZip } from "@reintersect/slack-export/testing";
import { Effect } from "effect";

const OUTPUT_PATH = fileURLToPath(new URL("./slack-export-small.zip", import.meta.url));

const TEAM_ID = "T_FAKE";

const user = (id: string, name: string) => ({
  id,
  team_id: TEAM_ID,
  name: name.toLowerCase(),
  real_name: name,
  deleted: false,
  is_bot: false,
  profile: {
    email: `${name.split(" ")[0]?.toLowerCase()}@fake-slack.test`,
    display_name: name,
    real_name: name,
    team: TEAM_ID,
  },
});

const message = (userId: string, ts: string, text: string) => ({
  type: "message",
  user: userId,
  ts,
  text,
});

const botMessage = (name: string, botId: string, ts: string, text: string) => ({
  type: "message",
  subtype: "bot_message",
  bot_id: botId,
  username: name,
  bot_profile: { id: botId, name, icons: { image_72: `https://fake-slack.test/${botId}.png` } },
  ts,
  text,
});

const INCIDENT_CHANNEL_ID = "C_INCIDENT_AUG";

const contents = {
  channels: [
    {
      id: "C_GENERAL",
      name: "general",
      created: 1_704_067_200,
      is_general: true,
      members: ["U_ADA", "U_GRACE"],
      topic: { value: "" },
      purpose: { value: "Everyone" },
    },
    {
      id: "C_ENGINEERING",
      name: "engineering",
      created: 1_704_067_200,
      members: ["U_ADA", "U_GRACE"],
      topic: { value: "" },
      purpose: { value: "Shipping" },
    },
    {
      id: INCIDENT_CHANNEL_ID,
      name: "incident-2026-08-20-payments",
      created: 1_787_212_800,
      is_archived: true,
      members: ["U_ADA", "U_GRACE"],
      topic: { value: "" },
      purpose: { value: "Payments API latency on 20 August" },
    },
  ],
  users: [user("U_ADA", "Ada Lovelace"), user("U_GRACE", "Grace Hopper")],
  dayFiles: [
    {
      folder: "general",
      date: "2026-09-01",
      messages: [
        message("U_ADA", "1788253200.000100", "Welcome to the new home"),
        message("U_GRACE", "1788256800.000200", "Glad to be here"),
      ],
    },
    {
      folder: "engineering",
      date: "2026-09-02",
      messages: [
        {
          ...message("U_ADA", "1788339600.000100", "Should we cut the release today?"),
          thread_ts: "1788339600.000100",
          reply_count: 1,
          reply_users: ["U_GRACE"],
          latest_reply: "1788343200.000200",
        },
        {
          ...message("U_GRACE", "1788343200.000200", "Yes, after the smoke tests pass"),
          thread_ts: "1788339600.000100",
          parent_user_id: "U_ADA",
        },
        message("U_GRACE", "1788346800.000300", "Release notes are in the doc"),
      ],
    },
    {
      folder: "incident-2026-08-20-payments",
      date: "2026-08-20",
      messages: [
        botMessage(
          "PagerDuty",
          "B_PAGERDUTY",
          "1787215200.000100",
          "Triggered: #4821 Payments API p95 latency above 2s",
        ),
        message("U_ADA", "1787215500.000200", "Payments API is slow, looking at the database pool"),
        {
          ...message(
            "U_GRACE",
            "1787216100.000300",
            "Pool is exhausted, rolling the connection limit back",
          ),
          thread_ts: "1787216100.000300",
          reply_count: 1,
          reply_users: ["U_ADA"],
          latest_reply: "1787216400.000400",
        },
        {
          ...message("U_ADA", "1787216400.000400", "Rollback is out, latency dropping"),
          thread_ts: "1787216100.000300",
          parent_user_id: "U_GRACE",
        },
        botMessage("Giphy", "B_GIPHY", "1787216700.000500", "https://giphy.test/party.gif"),
        {
          ...message(
            "U_GRACE",
            "1787217000.000600",
            "Resolved. Root cause: pool limit change in the morning deploy.",
          ),
          pinned_to: [INCIDENT_CHANNEL_ID],
        },
        botMessage(
          "PagerDuty",
          "B_PAGERDUTY",
          "1787217300.000700",
          "Resolved: #4821 Payments API p95 latency above 2s",
        ),
      ],
    },
  ],
};

await buildExportZip(contents).pipe(
  Effect.flatMap((bytes) => Effect.promise(() => writeFile(OUTPUT_PATH, bytes))),
  Effect.runPromise,
);
