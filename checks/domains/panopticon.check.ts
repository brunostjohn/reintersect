import { DnsAssertionBuilder, DnsMonitor, Frequency } from "checkly/constructs";

new DnsMonitor("panopticon-domain", {
  name: "Panopticon Domain",
  activated: true,
  maxResponseTime: 1000,
  degradedResponseTime: 500,
  frequency: Frequency.EVERY_5M,
  locations: ["us-east-1", "eu-central-1"],
  request: {
    query: "panopticon.reintersect.com",
    recordType: "CNAME",
    assertions: [
      DnsAssertionBuilder.jsonAnswer("$.Answer[0].data").equals(
        "f70e3c88844e685d.us-east-1.public.ad3ef1b8d7.a.cloudzero.app",
      ),
    ],
  },
});
