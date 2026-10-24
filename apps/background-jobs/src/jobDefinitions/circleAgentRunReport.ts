import {
  CIRCLE_AGENT_RUN_REPORT_JOB_ID,
  CircleAgentRunReportPayload,
} from "#circleAgent/runReport/types";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentRunReportDefinition = defineJob({
  id: CIRCLE_AGENT_RUN_REPORT_JOB_ID,
  payload: CircleAgentRunReportPayload,
});
