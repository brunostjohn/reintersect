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
});
