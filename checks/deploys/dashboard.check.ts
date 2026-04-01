import { Frequency, UrlAssertionBuilder, UrlMonitor } from "checkly/constructs";

new UrlMonitor("dashboard-page", {
  name: "Dashboard",
  activated: true,
  maxResponseTime: 10_000,
  degradedResponseTime: 5000,
  frequency: Frequency.EVERY_5M,
  request: {
    url: "https://app.reintersect.com",
    assertions: [UrlAssertionBuilder.statusCode().equals(200)],
  },
});
