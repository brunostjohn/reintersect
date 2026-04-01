import { ApiCheck, AssertionBuilder, Frequency } from "checkly/constructs";

new ApiCheck("api-healthz", {
  name: "API Healthz",
  locations: ["us-east-1", "eu-central-1"],
  frequency: Frequency.EVERY_30M,
  request: {
    method: "GET",
    url: "https://api.reintersect.com/healthz",
    assertions: [AssertionBuilder.statusCode().equals(200)],
  },
});
