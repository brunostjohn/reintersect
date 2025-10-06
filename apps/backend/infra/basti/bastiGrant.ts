/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { generateShortId } = await import("./bastiHelper");
const { TARGET_ACCESS_SECURITY_GROUP_NAME_PREFIX } = await import("./bastiConstants");
const { all } = await import("@pulumi/pulumi");

export interface BastiAccessSecurityGroupProps {
  /**
   * The VPC in which to create the security group.
   */
  readonly vpc: sst.aws.Vpc;

  /**
   * (Optional) The ID of the Basti access security group. The ID will be used to identify
   * any resources created within this construct. If not specified, a random ID will be generated.
   *
   * @default An 8-character pseudo-random string
   */
  readonly bastiId?: string;

  readonly bastionInstance: aws.ec2.Instance;
}

export class BastiSecurityGroup extends aws.ec2.SecurityGroup {
  #bastionInstance: aws.ec2.Instance;
  constructor(name: string, id: string, props: BastiAccessSecurityGroupProps) {
    const bastiId = props.bastiId ?? generateShortId(id);
    const securityGroupName = `${TARGET_ACCESS_SECURITY_GROUP_NAME_PREFIX}-${bastiId}`;

    super(id, {
      name: securityGroupName,
      vpcId: props.vpc.id,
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
          fromPort: 5432,
          toPort: 5432,
          protocol: "tcp",
          cidrBlocks: ["0.0.0.0/0"],
          securityGroups: [props.bastionInstance.vpcSecurityGroupIds[0]],
        },
        {
          fromPort: 6379,
          toPort: 6379,
          protocol: "tcp",
          cidrBlocks: ["0.0.0.0/0"],
          securityGroups: [props.bastionInstance.vpcSecurityGroupIds[0]],
        },
      ],
      tags: {
        Name: securityGroupName,
        BASTION_INSTANCE_CREATED_BY_TAG_NAME: "basti-cdk",
      },
    });

    this.#bastionInstance = props.bastionInstance;
  }
}
