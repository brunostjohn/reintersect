import { Frequency, UrlAssertionBuilder, UrlMonitor } from "checkly/constructs";

new UrlMonitor("landing-page", {
  name: "Landing Page",
  activated: true,
  maxResponseTime: 10_000,
  degradedResponseTime: 5000,
  frequency: Frequency.EVERY_5M,
  request: {
    url: "https://reintersect.com",
    assertions: [UrlAssertionBuilder.statusCode().equals(200)],
  },
});
