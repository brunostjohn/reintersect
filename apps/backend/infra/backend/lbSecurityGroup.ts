/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");

const lbSecurityGroup = new aws.ec2.SecurityGroup("BackendInternalLoadBalancerSecurityGroup", {
  vpcId: vpc.id,
  egress: [
    {
      fromPort: 0,
      toPort: 0,
      protocol: "-1",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
  ingress: [
    {
      fromPort: 0,
      toPort: 0,
      protocol: "-1",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
});

export { lbSecurityGroup };
