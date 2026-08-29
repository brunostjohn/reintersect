import { EXECUTE_RUNS_SECTION } from "./executeSection";
import {
  AGENT_GLOSSARY_SECTION,
  type AgentCorePromptContext,
  attributionSection,
  CHAT_ROLE_LINE,
  CONNECTED_APPS_SECTION,
  EVIDENCE_SECTION,
  EXECUTE_ROLE_LINE,
  PROGRESS_UPDATES_SECTION,
  RESPONSE_BEHAVIOR_SECTION,
  SEARCH_DISCIPLINE_SECTION,
  SYSTEM_METADATA_SECTION,
  sessionLabels,
  WEB_RESEARCH_SECTION,
} from "./sections";

const SECTION_SEPARATOR = "\n\n";

const compile = (sections: ReadonlyArray<string>) => `${sections.join(SECTION_SEPARATOR)}\n`;

export const DEV_PROMPT = (context: AgentCorePromptContext) =>
  compile([
    CHAT_ROLE_LINE,
    sessionLabels(context),
    AGENT_GLOSSARY_SECTION,
    SEARCH_DISCIPLINE_SECTION,
    EVIDENCE_SECTION,
    WEB_RESEARCH_SECTION,
    CONNECTED_APPS_SECTION,
    PROGRESS_UPDATES_SECTION,
    attributionSection(context),
    SYSTEM_METADATA_SECTION,
    RESPONSE_BEHAVIOR_SECTION,
  ]);

export const DEV_EXECUTE_PROMPT = (context: AgentCorePromptContext) =>
  compile([
    EXECUTE_ROLE_LINE,
    sessionLabels(context),
    AGENT_GLOSSARY_SECTION,
    SEARCH_DISCIPLINE_SECTION,
    EVIDENCE_SECTION,
    WEB_RESEARCH_SECTION,
    CONNECTED_APPS_SECTION,
    PROGRESS_UPDATES_SECTION,
    attributionSection(context),
    SYSTEM_METADATA_SECTION,
    EXECUTE_RUNS_SECTION,
    RESPONSE_BEHAVIOR_SECTION,
  ]);
