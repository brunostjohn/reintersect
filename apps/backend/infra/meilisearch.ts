/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { vpc } = await import("./vpc");
const { meilisearchMasterKey } = await import("./secrets");
const { cluster } = await import("./cluster");
const { CLOUDFLARE_ZONE_ID, DOMAIN, INTERNAL_PFX } = await import("./constants");

const meiliLbSecurityGroup = new aws.ec2.SecurityGroup(
  "MeilisearchInternalLoadBalancerSecurityGroup",
  {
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
  }
);
const meiliLb = new aws.lb.LoadBalancer("MeilisearchInternalALB", {
  internal: true,
  loadBalancerType: "application",
  subnets: vpc.privateSubnets,
  securityGroups: [meiliLbSecurityGroup.id],
  enableCrossZoneLoadBalancing: true,
});
const meiliLbTargetGroup = new aws.lb.TargetGroup("MeilisearchInternalLoadBalancerTargetGroup", {
  port: 7700,
  protocol: "HTTP",
  vpcId: vpc.id,
  namePrefix: "HTTP",
  targetType: "ip",
  ipAddressType: "ipv4",
  healthCheck: {
    path: "/health",
    protocol: "HTTP",
    port: "7700",
    interval: 30,
    timeout: 3,
  },
});
const meiliListener = new aws.lb.Listener("MeilisearchInternalLoadBalancerListener", {
  loadBalancerArn: meiliLb.arn,
  port: 80,
  protocol: "HTTP",
  defaultActions: [
    {
      type: "forward",
      targetGroupArn: meiliLbTargetGroup.arn,
    },
  ],
});

const meiliWafAcl = new aws.wafv2.WebAcl("MeilisearchServiceAlbWebAcl", {
  scope: "REGIONAL",
  defaultAction: { allow: {} },
  rules: [
    {
      name: "BlockMeilisearchHealthPath",
      priority: 2,
      action: { block: {} },
      statement: {
        byteMatchStatement: {
          fieldToMatch: { uriPath: {} },
          positionalConstraint: "EXACTLY",
          searchString: "/health",
          textTransformations: [
            {
              priority: 0,
              type: "NONE",
            },
          ],
        },
      },
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockMeilisearchHealthPath",
        sampledRequestsEnabled: true,
      },
    },
  ],
  visibilityConfig: {
    cloudwatchMetricsEnabled: true,
    metricName: "BlockMeilisearchPaths",
    sampledRequestsEnabled: true,
  },
});

const meilisearchVolume = new sst.aws.Efs("MeilisearchVolume", {
  vpc,
  performance: "general-purpose",
  throughput: "elastic",
});
const meilisearchService = new sst.aws.Service("MeilisearchService", {
  cluster,
  image: "getmeili/meilisearch:v1.16",
  cpu: $app.stage === "production" ? "2 vCPU" : "0.5 vCPU",
  memory: $app.stage === "production" ? "4 GB" : "1 GB",
  architecture: "arm64",
  loadBalancer: {
    domain: {
      name:
        $app.stage === "production"
          ? `sherlock.${DOMAIN}`
          : `${$app.stage}.sherlock${INTERNAL_PFX}.${DOMAIN}`,
      dns: sst.cloudflare.dns({
        zone: CLOUDFLARE_ZONE_ID,
      }),
    },
    rules: [
      {
        listen: "80/http",
        redirect: "443/https",
      },
      {
        listen: "443/https",
        forward: "7700/http",
      },
    ],
  },
  environment: {
    MEILI_MASTER_KEY: meilisearchMasterKey.value,
    MEILI_NO_ANALYTICS: "true",
    MEILI_ENV: "production",
    MEILI_EXPERIMENTAL_LOGS_MODE: "json",
  },
  wait: true,
  scaling: {
    min: 1,
    max: 1,
  },
  health: {
    command: ["CMD-SHELL", "curl -f http://localhost:7700/health || exit 1"],
    interval: "5 seconds",
    retries: 3,
    startPeriod: "300 seconds",
  },
  volumes: [
    {
      path: "/meili_data",
      efs: meilisearchVolume,
    },
  ],
  transform: {
    service: (args) => {
      // @ts-expect-error - this works but its a lil hacky
      args.loadBalancers.apply((s) =>
        s.push({
          targetGroupArn: meiliLbTargetGroup.arn,
          containerName: "MeilisearchService",
          containerPort: 7700,
        })
      );
    },
    target: {
      healthCheck: {
        path: "/health",
        protocol: "HTTP",
        port: "7700",
        interval: 30,
        timeout: 3,
        healthyThreshold: 2,
        unhealthyThreshold: 2,
      },
    },
  },
});

if (!$app.stage.startsWith("local")) {
  meilisearchService.nodes.loadBalancer.arn.apply((arn) => {
    new aws.wafv2.WebAclAssociation("MeilisearchServiceAlbWebAclAssociation", {
      resourceArn: arn,
      webAclArn: meiliWafAcl.arn,
    });
  });
}

export { meiliLb };
