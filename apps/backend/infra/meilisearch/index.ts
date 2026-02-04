/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");
const { privateAlb, publicAlb, securityGroup } = await import("./loadBalancers");

// THIS STUPID FUCKING THING GOT DELETED BY AMAZON
// FUCK YOU AMAZON
//
// const ami = await aws.ec2.getAmi({
//   mostRecent: true,
//   owners: ["amazon"],
//   filters: [
//     {
//       name: "name",
//       values: ["amzn2-ami-kernel-5.10-hvm-2.0.20250929.2-arm64-gp2"],
//     },
//   ],
// });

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
      cidrBlocks: $util
        .all([vpc.nodes.privateSubnets, vpc.nodes.publicSubnets])
        .apply(([privateSubnets, publicSubnets]) => [
          ...privateSubnets.map((subnet) => subnet.cidrBlock.apply((cidr) => cidr as string)),
          ...publicSubnets.map((subnet) => subnet.cidrBlock.apply((cidr) => cidr as string)),
        ]),
    },
  ],
});

const meilisearchRole = new aws.iam.Role("MeilisearchRole", {
  assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
    Service: "ec2.amazonaws.com",
  }),
  inlinePolicies: [
    {
      name: "session-manager-access",
      policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Action: [
              "ssm:UpdateInstanceInformation",
              "ssmmessages:CreateControlChannel",
              "ssmmessages:CreateDataChannel",
              "ssmmessages:OpenControlChannel",
              "ssmmessages:OpenDataChannel",
            ],
            Resource: "*",
          },
        ],
      }),
    },
    {
      name: "allow-cloudwatch-access",
      policy: $util
        .all([aws.getRegionOutput(), aws.getCallerIdentityOutput()])
        .apply(([region, identity]) =>
          JSON.stringify({
            Version: "2012-10-17",
            Statement: [
              {
                Action: [
                  "logs:CreateLogStream",
                  "logs:CreateLogGroup",
                  "logs:PutLogEvents",
                  "logs:DescribeLogStreams",
                ],
                Effect: "Allow",
                Resource: `arn:aws:logs:${region.id}:${identity.accountId}:log-group:*:*`,
              },
            ],
          }),
        ),
    },
  ],
});

const ssmPolicyAttachment = new aws.iam.RolePolicyAttachment("MeilisearchSSMPolicy", {
  role: meilisearchRole.name,
  policyArn: "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
});

const meilisearchInstanceProfile = new aws.iam.InstanceProfile("MeilisearchInstanceProfile", {
  role: meilisearchRole.name,
});

const meiliServer = new aws.ec2.Instance(
  "MeilisearchServer",
  {
    instanceType: $app.stage === "production" ? "t4g.medium" : "t4g.micro",
    // ami: ami.id,
    vpcSecurityGroupIds: [ec2SecurityGroup.id],
    associatePublicIpAddress: true,
    subnetId: vpc.publicSubnets[0].apply((subnet) => subnet),
    userData: MEILISEARCH_CLOUD_INIT,
    iamInstanceProfile: meilisearchInstanceProfile.name,
    metadataOptions: {
      httpTokens: "required",
    },
  },
  {
    ignoreChanges: ["ami"],
  },
);

const ebsVolume = new aws.ebs.Volume(
  "MeilisearchData",
  {
    size: 50,
    availabilityZone: meiliServer.availabilityZone,
  },
  {
    retainOnDelete: true,
  },
);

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

export {
  securityGroup,
  publicAlb,
  privateAlb,
  ebsAttachment,
  meiliServer,
  privateAttachment,
  publicAttachment,
  ssmPolicyAttachment,
};
