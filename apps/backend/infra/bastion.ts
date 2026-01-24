/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { vpc } = await import("./vpc");

const securityGroup = new aws.ec2.SecurityGroup("BastionSecurityGroup", {
  vpcId: vpc.id,
  ingress: [
    {
      fromPort: 0,
      toPort: 0,
      protocol: "-1",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
  egress: [
    {
      fromPort: 0,
      toPort: 0,
      protocol: "-1",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ]
});

const instance = new aws.ec2.Instance("BastionInstance", {
  instanceType: "t2.nano",
  vpcSecurityGroupIds: [securityGroup.id],
  subnetId: vpc.publicSubnets[0].apply((subnet) => subnet),
  associatePublicIpAddress: true,
  rootBlockDevice: {
    encrypted: true,
    volumeType: "gp2",
  },
  tags: {
    Name: "BastionInstance",
  }
});

export { instance };
