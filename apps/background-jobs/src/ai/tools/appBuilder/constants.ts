import { Duration } from "effect";
import { HARNESS_TURN_CAP } from "#ai/harness/harnessTurnCap";

export const APP_BUILDER_SKILL_PATH = "/opt/reintersect/skills/reintersect-app-builder/SKILL.md";

export const APP_BUILDER_DOCS_URL = "https://developers.reintersect.com";

export const APP_BUILDER_LLMS_URL = `${APP_BUILDER_DOCS_URL}/llms.txt`;

export const APP_BUILDER_TOKEN_LIFETIME = Duration.sum(HARNESS_TURN_CAP, Duration.minutes(10));

export const APP_BUILDER_BROKER_BUDGET = Duration.seconds(15);

export const APP_BUILDER_TOOL_NAMES = [
  "ShowAppPreview",
  "TryAppPreview",
  "ProposeAppPublish",
  "LinkAppRepository",
] as const;

export const TRY_APP_PREVIEW_WAIT = Duration.seconds(20);

export const TRY_APP_PREVIEW_POLL = Duration.seconds(1);

export const TRY_APP_PREVIEW_TEXT_LIMIT = 4000;

export const TRY_APP_PREVIEW_UPDATES_LIMIT = 10;

export const TRY_APP_PREVIEW_NEEDS_APPROVAL =
  "This preview run may change things in a connected tool, so it needs the member's approval, which isn't available in this run.";
