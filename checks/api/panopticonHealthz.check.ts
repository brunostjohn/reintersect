import { ApiCheck, AssertionBuilder, Frequency } from "checkly/constructs";

new ApiCheck("panopticon-healthz", {
  name: "Panopticon Healthz",
  locations: ["us-east-1", "eu-central-1"],
  frequency: Frequency.EVERY_30M,
  request: {
    method: "GET",
    url: "https://panopticon.reintersect.com/",
    assertions: [AssertionBuilder.statusCode().equals(200)],
  },
});
