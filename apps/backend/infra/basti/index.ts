/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { vpc } = await import("../vpc");
const { BASTION_INSTANCE_CLOUD_INIT } = await import("./bastiCloudinit");
const {
  BASTION_INSTANCE_CREATED_BY_TAG_NAME,
  BASTION_INSTANCE_ID_TAG_NAME,
  BASTION_INSTANCE_IN_USE_TAG_NAME,
  BASTION_INSTANCE_NAME_PREFIX,
  BASTION_INSTANCE_ROLE_NAME_PREFIX,
  BASTION_INSTANCE_ROLE_PATH_PREFIX,
  BASTION_INSTANCE_SECURITY_GROUP_NAME_PREFIX,
  BASTION_INSTANCE_UPDATED_TAG_NAME,
  BASTION_INSTANCE_UPDATING_TAG_NAME,
} = await import("./bastiConstants");
const { BastiSecurityGroup } = await import("./bastiGrant");

// THIS STUPID FUCKING THING GOT DELETED BY AMAZON
// FUCK YOU AMAZON
//
// const ami = await aws.ec2.getAmi({
//   mostRecent: true,
//   owners: ["amazon"],
//   filters: [
//     {
//       name: "name",
//       values: ["amzn2-ami-kernel-5.10-hvm-*-x86_64-gp2"],
//     },
//   ],
// });

const bastiId = `basti-${$app.stage}`;

const bastionRole = new aws.iam.Role("BastiInstanceRole", {
  assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
    Service: "ec2.amazonaws.com",
  }),
  name: `${BASTION_INSTANCE_ROLE_NAME_PREFIX}-${bastiId}-v2`,
  path: $interpolate`${BASTION_INSTANCE_ROLE_PATH_PREFIX}/${aws.getRegionOutput().id}/`,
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
      name: "basti-instance-ec2-access",
      policy: $util
        .all([aws.getRegionOutput(), aws.getCallerIdentityOutput()])
        .apply(([region, identity]) =>
          JSON.stringify({
            Version: "2012-10-17",
            Statement: [
              {
                Effect: "Allow",
                Action: ["ec2:DescribeInstances"],
                Resource: "*",
              },
              {
                Effect: "Allow",
                Action: ["ec2:CreateTags"],
                Resource: `arn:aws:ec2:${region.id}:${identity.accountId}:instance/*`,
              },
            ],
          }),
        ),
    },
  ],
});

const bastionInstanceProfile = new aws.iam.InstanceProfile("BastiInstanceProfile", {
  role: bastionRole.name,
});

const securityGroupName = `${BASTION_INSTANCE_SECURITY_GROUP_NAME_PREFIX}-${bastiId}`;
const bastionSecurityGroup = new aws.ec2.SecurityGroup("BastiSecurityGroup", {
  vpcId: vpc.id,
  name: securityGroupName,
  description: "Security group for Basti instance",
  egress: [
    {
      fromPort: 0,
      toPort: 0,
      protocol: "-1",
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
  tags: {
    Name: securityGroupName,
  },
});

const bastionInstance = new aws.ec2.Instance(
  `${BASTION_INSTANCE_NAME_PREFIX}-${bastiId}`,
  {
    // ami: ami.id,
    instanceType: "t2.micro",
    vpcSecurityGroupIds: [bastionSecurityGroup.id],
    iamInstanceProfile: bastionInstanceProfile.name,
    subnetId: vpc.publicSubnets[0].apply((subnet) => subnet),
    associatePublicIpAddress: true,
    userData: BASTION_INSTANCE_CLOUD_INIT,
    volumeTags: {
      [BASTION_INSTANCE_NAME_PREFIX]: bastiId,
      [BASTION_INSTANCE_IN_USE_TAG_NAME]: new Date().toISOString(),
      [BASTION_INSTANCE_CREATED_BY_TAG_NAME]: "basti-cdk",
    },
    metadataOptions: {
      httpTokens: "required",
    },
    rootBlockDevice: {
      encrypted: true,
      volumeType: "gp2",
    },
    tags: {
      Name: `${BASTION_INSTANCE_NAME_PREFIX}-${bastiId}`,
      [BASTION_INSTANCE_ID_TAG_NAME]: bastiId,
      [BASTION_INSTANCE_IN_USE_TAG_NAME]: new Date().toISOString(),
      [BASTION_INSTANCE_CREATED_BY_TAG_NAME]: "basti-cdk",
    },
  },
  {
    ignoreChanges: ["tags", "volumeTags", "tagsAll", "associatePublicIpAddress", "ami"],
  },
);

const bastiConnectSecurityGroup = new BastiSecurityGroup("BastiConnectSecurityGroup", bastiId, {
  vpc,
  bastionInstance,
});

export {
  bastionInstance,
  bastionRole,
  bastionSecurityGroup,
  bastiId,
  bastiConnectSecurityGroup,
  bastionInstanceProfile,
};
