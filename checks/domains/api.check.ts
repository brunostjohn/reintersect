import { DnsAssertionBuilder, DnsMonitor, Frequency } from "checkly/constructs";

new DnsMonitor("api-domain", {
  name: "API Domain",
  activated: true,
  maxResponseTime: 1000,
  degradedResponseTime: 500,
  frequency: Frequency.EVERY_5M,
  locations: ["us-east-1", "eu-central-1"],
  request: {
    query: "api.reintersect.com",
    recordType: "CNAME",
    assertions: [
      DnsAssertionBuilder.jsonAnswer("$.Answer[0].data").equals("p2k56jzk.up.railway.app"),
    ],
  },
});
