// i18n-ignore-file: story fixture content standing in for chat messages
import type { ChatScenario } from "./chatScenarioFixtures";
import {
  TRAY_DOC,
  TRAY_FILES,
  TRAY_MIXED,
  TRAY_QUAD,
} from "$lib/components/circleChat/tray/trayStoryFixtures";
import { message, reaction, STORY_LABELS, STORY_PEOPLE } from "./chatStoryFixtures";

const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;
const { PRICING, TYPING, VENDOR } = STORY_LABELS;

export const ATTACHMENTS_IN_CONTEXT_SCENARIO: ChatScenario = {
  starts: ["mira-shots", "ada-review", "kai-vendor"],
  rows: [
    message({
      id: "mira-shots",
      author: MIRA,
      minutes: 58,
      conversation: PRICING,
      text: ["pricing page on staging, desktop and phone"],
      attachments: TRAY_QUAD,
    }),
    message({
      id: "theo-shots",
      author: THEO,
      minutes: 56,
      conversation: PRICING,
      text: ["the discount banner wraps on the phone one, otherwise 👌"],
      reactions: [reaction({ emoji: "👀", by: [MIRA] })],
    }),
    message({
      id: "theo-paste",
      author: THEO,
      minutes: 50,
      conversation: PRICING,
      text: ["maker comment draft, read when you can"],
      attachments: TRAY_DOC,
    }),
    message({
      id: "kai-sleep",
      author: KAI,
      minutes: 47,
      conversation: TYPING,
      text: ["typing dots stuck again after my laptop slept"],
    }),
    message({
      id: "ada-review",
      author: ADA,
      minutes: 40,
      conversation: PRICING,
      text: ["everything for the launch review in one place"],
      attachments: TRAY_MIXED,
      reactions: [reaction({ emoji: "🙏", by: [KAI, THEO] })],
    }),
    message({
      id: "mira-review",
      author: MIRA,
      minutes: 38,
      conversation: PRICING,
      text: ["reading the plan now"],
    }),
    message({
      id: "kai-vendor",
      author: KAI,
      minutes: 30,
      conversation: VENDOR,
      text: ["status page renewal quotes, plus the export from the old one"],
      attachments: TRAY_FILES,
    }),
    message({
      id: "ada-vendor",
      author: ADA,
      minutes: 28,
      conversation: VENDOR,
      text: ["cheaper one is fine if the export imports cleanly"],
    }),
  ],
};
