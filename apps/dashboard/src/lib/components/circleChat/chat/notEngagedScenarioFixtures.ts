// i18n-ignore-file: story fixture content standing in for chat messages
import type { ChatScenario } from "./chatScenarioFixtures";
import { NOT_ENGAGED } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { message, STORY_LABELS, STORY_PEOPLE } from "./chatStoryFixtures";

const { KAI, MIRA } = STORY_PEOPLE;
const { VENDOR } = STORY_LABELS;

export const NOT_ENGAGED_SCENARIO: ChatScenario = {
  starts: ["fyi-testflight", "fyi-vendor"],
  rows: [
    message({
      id: "fyi-testflight",
      author: KAI,
      minutes: 9,
      conversation: NOT_ENGAGED,
      text: ["TestFlight build 214 is up, it has the new onboarding"],
    }),
    message({
      id: "fyi-testflight-notes",
      author: KAI,
      minutes: 8,
      conversation: NOT_ENGAGED,
      text: ["release notes are in the usual doc"],
    }),
    message({
      id: "fyi-vendor",
      author: MIRA,
      minutes: 6,
      conversation: VENDOR,
      text: ["which status page vendor are we going with? I need it before Friday"],
    }),
  ],
};
