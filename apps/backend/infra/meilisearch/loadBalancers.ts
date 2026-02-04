/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { DOMAIN, INTERNAL_PFX, CLOUDFLARE_ZONE_ID } = await import("../constants");
const { vpc } = await import("../vpc");

const securityGroup = new aws.ec2.SecurityGroup("MeilisearchLBSecurityGroup", {
  ingress: [
    {
      protocol: "-1",
      fromPort: 0,
      toPort: 0,
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
  egress: [
    {
      protocol: "-1",
      fromPort: 0,
      toPort: 0,
      cidrBlocks: ["0.0.0.0/0"],
    },
  ],
  vpcId: vpc.id,
});

const meiliSSLCertificate = new aws.acm.Certificate("MeilisearchSSLCertificate", {
  domainName:
    $app.stage === "production"
      ? `sherlock.${DOMAIN}`
      : `${$app.stage}.sherlock${INTERNAL_PFX}.${DOMAIN}`,
  validationMethod: "DNS",
});

const dns = sst.cloudflare.dns({
  zone: CLOUDFLARE_ZONE_ID,
});

meiliSSLCertificate.domainValidationOptions.apply((options) =>
  options.map(({ domainName, resourceRecordName, resourceRecordType, resourceRecordValue }) =>
    dns.createRecord(
      domainName,
      {
        name: resourceRecordName,
        type: resourceRecordType,
        value: resourceRecordValue,
      },
      {},
    ),
  ),
);

const meiliSSLValidation = new aws.acm.CertificateValidation("MeilisearchSSLValidation", {
  certificateArn: meiliSSLCertificate.arn,
  validationRecordFqdns: meiliSSLCertificate.domainValidationOptions.apply((options) =>
    options.map((option) => option.resourceRecordName),
  ),
});

const privateAlb = new awsx.lb.ApplicationLoadBalancer(
  "MeilisearchInternalALB",
  {
    listener: {
      port: 80,
    },
    internal: true,
    securityGroups: [securityGroup.id],
    subnetIds: vpc.privateSubnets,
    defaultTargetGroup: {
      port: 80,
      protocol: "HTTP",
      healthCheck: {
        path: "/health",
        protocol: "HTTP",
        port: "80",
        interval: 30,
        timeout: 3,
        healthyThreshold: 2,
        unhealthyThreshold: 10,
      },
    },
  },
  {
    dependsOn: [meiliSSLValidation],
  },
);

const publicAlb = new awsx.lb.ApplicationLoadBalancer(
  "MeilisearchPublicALB",
  {
    listeners: [
      {
        port: 443,
        protocol: "HTTPS",
        certificateArn: meiliSSLCertificate.arn,
        sslPolicy: "ELBSecurityPolicy-TLS13-1-2-2021-06",
      },
      {
        port: 80,
        protocol: "HTTP",
        defaultActions: [
          {
            type: "redirect",
            redirect: {
              port: "443",
              protocol: "HTTPS",
              statusCode: "HTTP_301",
            },
          },
        ],
      },
    ],
    internal: false,
    securityGroups: [securityGroup.id],
    subnetIds: vpc.publicSubnets,
    defaultTargetGroup: {
      port: 80,
      protocol: "HTTP",
      healthCheck: {
        path: "/health",
        protocol: "HTTP",
        port: "80",
        interval: 30,
        timeout: 3,
        healthyThreshold: 2,
        unhealthyThreshold: 10,
      },
    },
  },
  {
    dependsOn: [meiliSSLValidation],
  },
);

publicAlb.loadBalancer.dnsName.apply((dnsName) => {
  dns.createRecord(
    "reintersect-meilisearch",
    {
      name:
        $app.stage === "production"
          ? `sherlock.${DOMAIN}`
          : `${$app.stage}.sherlock${INTERNAL_PFX}.${DOMAIN}`,
      type: "CNAME",
      value: dnsName,
    },
    {},
  );
});

export { privateAlb, publicAlb, securityGroup };
