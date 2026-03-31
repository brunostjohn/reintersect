import { DnsAssertionBuilder, DnsMonitor, Frequency } from "checkly/constructs";

new DnsMonitor("root-domain", {
  name: "Root Domain",
  activated: true,
  maxResponseTime: 1000,
  degradedResponseTime: 500,
  frequency: Frequency.EVERY_5M,
  locations: ["us-east-1", "eu-central-1"],
  request: {
    query: "reintersect.com",
    recordType: "A",
    assertions: [DnsAssertionBuilder.jsonAnswer("$.Answer[0].data").equals("216.150.1.1")],
  },
});
