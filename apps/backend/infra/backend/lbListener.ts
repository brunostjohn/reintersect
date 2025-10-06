/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { backendLb } = await import("./lb");
const { lbTargetGroup } = await import("./lbTargetGroup");

const listener = new aws.lb.Listener("BackendInternalLoadBalancerListener", {
  loadBalancerArn: backendLb.arn,
  port: 80,
  protocol: "HTTP",
  defaultActions: [
    {
      type: "forward",
      targetGroupArn: lbTargetGroup.arn,
    },
  ],
});

export { listener as backendListener };
