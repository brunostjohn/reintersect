import { test } from "@playwright/test";

const DECISION_PIPELINE_DISABLED =
  "The e2e stack sets DECISION_PROCESSING_ENABLED=false (createE2eEnvironment in packages/dev-stack/src/environment.ts), so the worker never runs the decision jobs whose publication step (deliverPublishedDecision) enqueues Connect decision-card deliveries.";

test.describe("Connect decision cards", () => {
  test("a published decision posts a card in the Slack thread and in the peer circle", () => {
    test.skip(true, DECISION_PIPELINE_DISABLED);
  });

  test("a published decision reacts on the Discord message and posts a Resolved card in its thread", () => {
    test.skip(true, DECISION_PIPELINE_DISABLED);
  });
});
