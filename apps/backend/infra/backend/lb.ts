/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");
const { lbSecurityGroup } = await import("./lbSecurityGroup");

const lb = new aws.lb.LoadBalancer("BackendInternalALB", {
  internal: true,
  loadBalancerType: "application",
  subnets: vpc.privateSubnets,
  securityGroups: [lbSecurityGroup.id],
  enableCrossZoneLoadBalancing: true,
});

export { lb as backendLb };
