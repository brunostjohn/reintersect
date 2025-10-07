/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");
const { privateAlb, publicAlb, securityGroup } = await import("./loadBalancers");

const ami = aws.ec2.getAmi({
  mostRecent: true,
  owners: ["amazon"],
  filters: [
    {
      name: "name",
      values: ["amzn2-ami-kernel-5.10-hvm-*-arm64-gp2"],
    },
  ],
});

const { MEILISEARCH_CLOUD_INIT } = await import("./cloudInit");

const ec2SecurityGroup = new aws.ec2.SecurityGroup("MeilisearchEC2SecurityGroup", {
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
      fromPort: 80,
      toPort: 80,
      protocol: "tcp",
      cidrBlocks: ["0.0.0.0/0"],
    },
    {
      fromPort: 22,
      toPort: 22,
      protocol: "tcp",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
});

const meiliServer = new aws.ec2.Instance("MeilisearchServer", {
  instanceType: $app.stage === "production" ? "t4g.medium" : "t4g.micro",
  ami: ami.then((ami) => ami.id),
  vpcSecurityGroupIds: [ec2SecurityGroup.id],
  associatePublicIpAddress: true,
  subnetId: vpc.privateSubnets[0].apply((subnet) => subnet),
  userData: MEILISEARCH_CLOUD_INIT,
});

const ebsVolume = new aws.ebs.Volume("MeilisearchData", {
  size: 20,
  availabilityZone: meiliServer.availabilityZone,
});

const ebsAttachment = new aws.ec2.VolumeAttachment("MeilisearchDataAttachment", {
  deviceName: "/dev/xvdb",
  volumeId: ebsVolume.id,
  instanceId: meiliServer.id,
});

const privateAttachment = new awsx.lb.TargetGroupAttachment("MeilisearchPrivateAttachment", {
  targetGroup: privateAlb.defaultTargetGroup,
  // @ts-expect-error - we're pretending this is ok
  instance: meiliServer,
});

const publicAttachment = new awsx.lb.TargetGroupAttachment("MeilisearchPublicAttachment", {
  targetGroup: publicAlb.defaultTargetGroup,
  // @ts-expect-error - we're pretending this is ok
  instance: meiliServer,
});

export { meiliServer, securityGroup, publicAlb, privateAlb };
