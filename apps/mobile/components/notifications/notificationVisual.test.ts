/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  AudioLines,
  Hourglass,
  ListChecks,
  MessageCircleReply,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  Reply,
  Unplug,
} from "lucide-react-native";
import { getNotificationVisual, showsAppIcon } from "./notificationVisual";

const replyData = (replyAuthors: unknown[]) => ({ replyAuthors, workflow: "new-post-activity" });

it("keeps an external reply author instead of dropping the whole visual", () => {
  const visual = getNotificationVisual({
    avatar: null,
    data: replyData([
      {
        firstName: "Aaron",
        id: "seedcx-actor-rocicorp-aaron",
        kind: "external",
        lastName: "Boodman",
      },
    ]),
  });

  expect(visual.workflowIcon).toBe(MessageCircleReply);
  expect(visual.replyAuthors).toEqual([
    {
      avatar: undefined,
      id: "seedcx-actor-rocicorp-aaron",
      initials: "AB",
      kind: "external",
      name: "Aaron Boodman",
    },
  ]);
  expect(showsAppIcon(visual)).toBe(false);
});

it("decodes a mixed collage with external, member and agent authors", () => {
  const visual = getNotificationVisual({
    avatar: null,
    data: replyData([
      { firstName: "Aaron", id: "actor-external", kind: "external" },
      { firstName: "Ada", id: "member-ada", kind: "member" },
      { id: "reintersect", kind: "agent" },
    ]),
  });

  expect(visual.replyAuthors.map(({ kind }) => kind)).toEqual(["external", "member", "agent"]);
});

it("drops the reply authors when a kind is unknown", () => {
  const visual = getNotificationVisual({
    avatar: null,
    data: replyData([{ firstName: "Aaron", id: "actor-1", kind: "robot" }]),
  });

  expect(visual.replyAuthors).toEqual([]);
  expect(visual.workflowIcon).toBeUndefined();
});

it.each([
  ["connect-call-started", Phone, true],
  ["connect-call-summary-ready", AudioLines, true],
  ["connect-conversion-reminder", Hourglass, false],
  ["call-ringing", PhoneIncoming, false],
  ["call-missed", PhoneMissed, false],
  ["chat-inline-reply", Reply, false],
  ["conversation-waiting-on-you", Hourglass, false],
  ["conversation-loop-changes", ListChecks, true],
  ["workspace-integration-needs-reconnect", Unplug, false],
])("gives %s its icon", (workflow, icon, multiLineBody) => {
  const visual = getNotificationVisual({
    avatar: null,
    data: { circleEmoji: "🦀", circleName: "Rocicorp", workflow },
  });

  expect(visual.workflowIcon).toBe(icon);
  expect(visual.multiLineBody).toBe(multiLineBody);
});

it.each([
  "conversation-agreed",
  "agent-tool-approval",
  "agent-changes-ready",
  "promise-due",
  "move-requested",
  "follow-up-due",
  "dm-agent-replied",
  "conversation-moved-from-dm",
])("leaves %s on the fallback bell like the web", (workflow) => {
  expect(getNotificationVisual({ avatar: null, data: { workflow } }).workflowIcon).toBeUndefined();
});
