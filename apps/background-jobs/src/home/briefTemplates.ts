import type { HomeBriefEvent, HomeBriefPhrases } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { templateHomeBriefSentences } from "@reintersect/effect/schema";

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

export const templateBriefSentences = (events: ReadonlyArray<HomeBriefEvent>) =>
  templateHomeBriefSentences(events, HOME_BRIEF_PHRASES);
