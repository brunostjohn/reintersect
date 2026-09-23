import type { BackendAnalyticsEventProperties } from "./types";
import { expectTypeOf, it } from "vitest";

it("does not accept arbitrary diagnostics as product failure categories", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["connection_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["connection_refresh_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["model_provider_connect_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["decision_failed"]["failure_code"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["decision_failed"]["stage"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_failed"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_failed"]["provider_cause"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_task_outcome_recorded"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_conversation_compacted"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["event_kind"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["load_purpose"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_coding_sandbox_woken"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    NonNullable<BackendAnalyticsEventProperties["agent_coding_sandbox_woken"]["failure_reason"]>
  >();
});
