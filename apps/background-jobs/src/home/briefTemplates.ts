import type { HomeBriefPhrases, HomeBriefSentence } from "@reintersect/effect/schema";
import type { BriefEvent, HomeBriefStoryEvent } from "#home/types";
import { m } from "@reintersect/copy/messages";
import {
  HOME_BRIEF_MAX_SENTENCES,
  homeBriefSourcesOf,
  templateHomeBriefSentences,
} from "@reintersect/effect/schema";
import { Array } from "effect";
import { briefCitationOf, isHomeBriefEvent } from "#home/briefStories";

export const HOME_BRIEF_PHRASES: HomeBriefPhrases = {
  agentFinished: m.activity_brief_agent_finished,
  agentChanges: m.activity_brief_agent_changes,
  agentFailed: m.activity_brief_agent_failed,
  decided: m.activity_brief_decided,
  decidedUnattributed: m.activity_brief_decided_unattributed,
  agreed: m.activity_brief_agreed,
  moved: m.activity_brief_moved,
  recap: m.activity_brief_recap,
  untitled: m.activity_brief_untitled,
  status: m.circle_chat_status_phase,
};

const storySentence = (event: HomeBriefStoryEvent): HomeBriefSentence => ({
  id: event.id,
  section: "moved",
  text: m.activity_brief_story_moved({
    title: event.title ?? HOME_BRIEF_PHRASES.untitled(),
    status: HOME_BRIEF_PHRASES.status({ phase: event.phase }),
  }),
  sure: true,
  citations: [briefCitationOf(event)],
  ...homeBriefSourcesOf([event]),
});

export const templateBriefSentences = (events: ReadonlyArray<BriefEvent>) => {
  const [stories, homeEvents] = Array.partition(events, isHomeBriefEvent);

  return Array.take(
    [
      ...templateHomeBriefSentences(homeEvents, HOME_BRIEF_PHRASES),
      ...Array.map(stories, storySentence),
    ],
    HOME_BRIEF_MAX_SENTENCES,
  );
};
