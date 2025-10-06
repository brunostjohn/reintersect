/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");

const lbTargetGroup = new aws.lb.TargetGroup("BackendInternalLoadBalancerTargetGroup", {
  port: 3000,
  protocol: "HTTP",
  vpcId: vpc.id,
  namePrefix: "HTTP",
  targetType: "ip",
  ipAddressType: "ipv4",
  healthCheck: {
    path: "/healthz",
    protocol: "HTTP",
    interval: 30,
    timeout: 3,
  },
});

export { lbTargetGroup };
