/* eslint-disable */
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "reintersect-backend",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "cloudflare",
      providers: {
        aws: {
          profile: process.env.IN_GHA
            ? undefined
            : input.stage === "production"
              ? "reintersect-prod"
              : "reintersect-dev",
          region: "eu-west-1",
        },
        cloudflare: "6.8.0",
      },
    };
  },
  async run() {
    const aiKey = new sst.Secret("AI_KEY", process.env.AI_KEY);
    const aiProvider = new sst.Secret("AI_PROVIDER", "openrouter");
    const aiSummaryModel = new sst.Secret("AI_SUMMARY_MODEL", "openai/gpt-4o-mini-2024-07-18");
    const betterAuthSecret = new sst.Secret("BETTER_AUTH_SECRET", process.env.BETTER_AUTH_SECRET);
    const featurebaseJwtSecret = new sst.Secret(
      "FEATUREBASE_JWT_SECRET",
      process.env.FEATUREBASE_JWT_SECRET
    );
    const featurebaseHashKey = new sst.Secret(
      "FEATUREBASE_USER_HASH_KEY",
      process.env.FEATUREBASE_USER_HASH_KEY
    );
    const googleClientId = new sst.Secret("GOOGLE_CLIENT_ID", process.env.GOOGLE_CLIENT_ID);
    const googleClientSecret = new sst.Secret(
      "GOOGLE_CLIENT_SECRET",
      process.env.GOOGLE_CLIENT_SECRET
    );
    const intercomApiSecret = new sst.Secret(
      "INTERCOM_API_SECRET",
      process.env.INTERCOM_API_SECRET
    );
    const intercomHmacKey = new sst.Secret("INTERCOM_HMAC_KEY", process.env.INTERCOM_HMAC_KEY);
    const posthogApiToken = new sst.Secret("POSTHOG_API_TOKEN", process.env.POSTHOG_API_TOKEN);
    const resendApiKey = new sst.Secret("RESEND_API_KEY", process.env.RESEND_API_KEY);
    const sentryDsn = new sst.Secret("SENTRY_DSN", process.env.SENTRY_DSN);
    const sentryOrg = new sst.Secret("SENTRY_ORG", process.env.SENTRY_ORG);
    const sentryProjectId = new sst.Secret("SENTRY_PROJECT_ID", process.env.SENTRY_PROJECT_ID);
    const stripeSecretKey = new sst.Secret("STRIPE_SECRET_KEY", process.env.STRIPE_SECRET_KEY);
    const stripeWebhookSecret = new sst.Secret(
      "STRIPE_WEBHOOK_SECRET",
      process.env.STRIPE_WEBHOOK_SECRET
    );
    const meilisearchMasterKey = new sst.Secret(
      "MEILISEARCH_MASTER_KEY",
      process.env.MEILISEARCH_MASTER_KEY
    );
    const meilisearchUrl = new sst.Secret("MEILISEARCH_URL", "https://edge.meilisearch.com");
    const meilisearchSearchApiKey = new sst.Secret(
      "MEILISEARCH_SEARCH_API_KEY",
      process.env.MEILISEARCH_SEARCH_API_KEY
    );
    const meilisearchSearchApiKeyUid = new sst.Secret(
      "MEILISEARCH_SEARCH_API_KEY_UID",
      process.env.MEILISEARCH_SEARCH_API_KEY_UID
    );

    const apollo = new sst.aws.Bucket("ApolloBucket", { access: "cloudfront" });
    const apolloRouter = new sst.aws.Router("ApolloRouter", {
      domain: {
        name:
          $app.stage === "production"
            ? "apollo.cdn.reintersect.com"
            : `${$app.stage}.apollo.cdn-internal.corp.reintersect.com`,
        dns: sst.cloudflare.dns({
          zone: "2e0017657aa2c9b3af24548d27f67218",
        }),
      },
    });
    apolloRouter.routeBucket("/", apollo);

    const pulumi = await import("@pulumi/pulumi");

    const cloudfrontPublicKeyBase64Encoded = new sst.Secret(
      "CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED",
      process.env.CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED
    );
    const cloudfrontPrivateKeyBase64Encoded = new sst.Secret(
      "CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED",
      process.env.CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED
    );

    const { base64decode } = await import("nodejs-base64");

    const cdnSigningKeyPair = new aws.cloudfront.PublicKey("AphroditeCdnSigningKeyPair", {
      comment: "CDN signing key pair for signed URLs",
      encodedKey: cloudfrontPublicKeyBase64Encoded.value.apply((v) => base64decode(v)),
    });

    const keypairId = new sst.Secret("CLOUDFRONT_KEYPAIR_ID", cdnSigningKeyPair.id);

    const cdnKeyGroup = new aws.cloudfront.KeyGroup("AphroditeCdnKeyGroup", {
      comment: "CDN key group for signed URLs",
      items: [cdnSigningKeyPair.id],
    });

    const aphrodite = new sst.aws.Bucket("AphroditeBucket", { access: "cloudfront" });

    const aphroditeRouter = new sst.aws.Router("AphroditeRouter", {
      domain: {
        name:
          $app.stage === "production"
            ? "aphrodite.cdn.reintersect.com"
            : `${$app.stage}.aphrodite.cdn-internal.corp.reintersect.com`,
        dns: sst.cloudflare.dns({
          zone: "2e0017657aa2c9b3af24548d27f67218",
        }),
      },
      transform: {
        cdn: (args) => {
          args.orderedCacheBehaviors = pulumi
            .all([args.orderedCacheBehaviors, args.defaultCacheBehavior])
            .apply(([existing, defaultBehavior]) => {
              const newBehavior = {
                pathPattern: "/*",
                targetOriginId: defaultBehavior.targetOriginId,
                viewerProtocolPolicy: "redirect-to-https",
                cachePolicyId: defaultBehavior.cachePolicyId,
                originRequestPolicyId: defaultBehavior.originRequestPolicyId,
                functionAssociations: defaultBehavior?.functionAssociations,
                trustedKeyGroups: [cdnKeyGroup.id],
                allowedMethods: ["GET", "HEAD"],
                cachedMethods: ["GET", "HEAD"],
              };

              return [...(existing ?? []), newBehavior];
            });
        },
      },
    });
    aphroditeRouter.routeBucket("/", aphrodite);

    const vpc = new sst.aws.Vpc("BackendVPC", { bastion: true });
    const redis = new sst.aws.Redis("BackendRedis", {
      vpc,
      cluster: { nodes: $app.stage === "production" ? 2 : 1 },
      engine: "valkey",
      version: "7.2",
      instance: $app.stage === "production" ? "t4g.micro" : "t4g.micro",
      dev: {
        port: 6379,
        host: "localhost",
        username: "redis",
      },
      parameters: {
        "maxmemory-policy": "noeviction",
      },
    });

    const database = new sst.aws.Aurora("BackendDatabase", {
      vpc,
      engine: "postgres",
      version: "16.8",
      database: "reintersect",
      username: "postgres",
      replicas: 0,
      scaling: {
        min: $app.stage === "production" ? "1 ACU" : "0.5 ACU",
        max: $app.stage === "production" ? "2 ACU" : "1 ACU",
      },
      transform: {
        clusterParameterGroup: {
          parameters: [
            {
              name: "rds.logical_replication",
              value: "1",
              applyMethod: "pending-reboot",
            },
          ],
        },
      },
      dev: {
        username: "postgres",
        password: "postgres",
        database: "postgres",
        host: "localhost",
        port: 5432,
      },
    });

    const cluster = new sst.aws.Cluster("BackendCluster", { vpc });

    const { execSync } = await import("child_process");
    const { readFile } = await import("fs/promises");
    const { parse } = await import("yaml");
    const zeroVersion = (
      await readFile("../../pnpm-workspace.yaml", "utf-8").then(
        (yaml) => parse(yaml).catalog["@rocicorp/zero"]
      )
    )
      .toString()
      .trim();

    const commitHash = execSync("git rev-parse HEAD").toString().trim();

    const replicationBucket = new sst.aws.Bucket("ReplicationBucket");

    const conn = new sst.Secret(
      "ZERO_POSTGRES_CONNECTION_STRING",
      $interpolate`postgres://${database.username}:${database.password}@${database.host}:${database.port}/${database.database}`
    );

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
    const lb = new aws.lb.LoadBalancer("BackendInternalALB", {
      internal: true,
      loadBalancerType: "application",
      subnets: vpc.privateSubnets,
      securityGroups: [lbSecurityGroup.id],
      enableCrossZoneLoadBalancing: true,
    });
    const lbTargetGroup = new aws.lb.TargetGroup("BackendInternalLoadBalancerTargetGroup", {
      port: 3000,
      protocol: "HTTP",
      vpcId: vpc.id,
      namePrefix: "HTTP",
      targetType: "ip",
      ipAddressType: "ipv4",
      healthCheck: {
        path: "/healthz",
        protocol: "HTTP",
        interval: 30,
        timeout: 3,
      },
    });
    const listener = new aws.lb.Listener("BackendInternalLoadBalancerListener", {
      loadBalancerArn: lb.arn,
      port: 80,
      protocol: "HTTP",
      defaultActions: [
        {
          type: "forward",
          targetGroupArn: lbTargetGroup.arn,
        },
      ],
    });

    const workerService = new sst.aws.Service("WorkerService", {
      cluster,
      image: {
        context: "../../",
        dockerfile: "apps/backend/Dockerfile.worker",
      },
      dev: {
        command: "sh -c 'cd apps/backend && bun run --watch src/worker/index.ts'",
      },
      link: [
        redis,
        database,
        apollo,
        aphrodite,
        keypairId,
        cloudfrontPublicKeyBase64Encoded,
        cloudfrontPrivateKeyBase64Encoded,
        aiKey,
        aiProvider,
        aiSummaryModel,
        betterAuthSecret,
        featurebaseJwtSecret,
        featurebaseHashKey,
        googleClientId,
        googleClientSecret,
        intercomApiSecret,
        intercomHmacKey,
        posthogApiToken,
        resendApiKey,
        sentryDsn,
        sentryOrg,
        sentryProjectId,
        stripeSecretKey,
        stripeWebhookSecret,
        aphroditeRouter,
        apolloRouter,
        meilisearchMasterKey,
        meilisearchUrl,
        meilisearchSearchApiKey,
        meilisearchSearchApiKeyUid,
      ],
      environment: {
        APP_ENV: "production",
        BETTER_AUTH_URL:
          $app.stage === "production"
            ? `https://api.reintersect.com`
            : `https://${$app.stage}.api-internal.corp.reintersect.com`,
        GIT_VERSION_HASH: `${$app.stage === "production" ? "" : `nonprod-${$app.stage}-`}${commitHash}`,
        APP_STAGE: $app.stage,
        REINTERSECT_WORKER: "1",
      },
      health: {
        command: ["CMD-SHELL", "curl -f http://localhost:3001/healthz || exit 1"],
        interval: "30 seconds",
        timeout: "5 seconds",
        retries: 3,
        startPeriod: "10 seconds",
      },
      memory: "1 GB",
      cpu: "0.5 vCPU",
      architecture: "arm64",
      scaling: {
        cpuUtilization: 60,
        min: $app.stage === "production" ? 2 : 1,
        max: $app.stage === "production" ? 4 : 1,
      },
      capacity: $app.stage === "production" ? undefined : "spot",
      wait: true,
    });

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
    const meiliLbTargetGroup = new aws.lb.TargetGroup(
      "MeilisearchInternalLoadBalancerTargetGroup",
      {
        port: 7700,
        protocol: "HTTP",
        vpcId: vpc.id,
        namePrefix: "HTTP",
        targetType: "ip",
        ipAddressType: "ipv4",
        healthCheck: {
          path: "/health",
          protocol: "HTTP",
          interval: 30,
          timeout: 3,
        },
      }
    );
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
              ? "sherlock.reintersect.com"
              : `${$app.stage}.sherlock-internal.corp.reintersect.com`,
          dns: sst.cloudflare.dns({
            zone: "2e0017657aa2c9b3af24548d27f67218",
          }),
        },
        health: {
          "7700/http": {
            path: "/health",
            interval: "5 seconds",
            healthyThreshold: 2,
            timeout: "3 seconds",
          },
        },
        ports: [
          {
            listen: "443/https",
            forward: "7700/http",
          },
        ],
        rules: [
          {
            listen: "80/http",
            redirect: "443/https",
          },
        ],
      },
      environment: {
        MEILI_MASTER_KEY: meilisearchMasterKey.value,
        MEILI_NO_ANALYTICS: "1",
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

    const backendService = new sst.aws.Service("BackendService", {
      dev: {
        url: "http://localhost:3000",
        command: "sh -c 'cd apps/backend && bun run --watch src/index.ts'",
      },
      link: [
        redis,
        database,
        apollo,
        aphrodite,
        keypairId,
        cloudfrontPublicKeyBase64Encoded,
        cloudfrontPrivateKeyBase64Encoded,
        aiKey,
        aiProvider,
        aiSummaryModel,
        betterAuthSecret,
        featurebaseJwtSecret,
        featurebaseHashKey,
        googleClientId,
        googleClientSecret,
        intercomApiSecret,
        intercomHmacKey,
        posthogApiToken,
        resendApiKey,
        sentryDsn,
        sentryOrg,
        sentryProjectId,
        stripeSecretKey,
        stripeWebhookSecret,
        aphroditeRouter,
        apolloRouter,
        meilisearchMasterKey,
        meilisearchUrl,
        meilisearchSearchApiKey,
        meilisearchSearchApiKeyUid,
      ],
      cluster,
      image: {
        context: "../../",
        dockerfile: "apps/backend/Dockerfile",
      },
      health: {
        command: ["CMD-SHELL", "curl -f http://localhost:3000/healthz || exit 1"],
        interval: "30 seconds",
        timeout: "5 seconds",
        retries: 3,
        startPeriod: "10 seconds",
      },
      transform: {
        service: (args) => {
          // @ts-expect-error - this works but its a lil hacky
          args.loadBalancers.apply((s) =>
            s.push({
              targetGroupArn: lbTargetGroup.arn,
              containerName: "BackendService",
              containerPort: 3000,
            })
          );
        },
        target: {
          stickiness: {
            enabled: true,
            type: "lb_cookie",
            cookieDuration: 120,
          },
          healthCheck: {
            path: "/healthz",
            protocol: "HTTP",
            interval: 30,
            timeout: 3,
            healthyThreshold: 2,
            unhealthyThreshold: 2,
          },
        },
      },
      loadBalancer: {
        domain: {
          name:
            $app.stage === "production"
              ? "api.reintersect.com"
              : `${$app.stage}.api-internal.corp.reintersect.com`,
          dns: sst.cloudflare.dns({
            zone: "2e0017657aa2c9b3af24548d27f67218",
          }),
        },
        rules: [
          { listen: "443/https", forward: "3000/http" },
          {
            listen: "80/http",
            redirect: "443/https",
          },
        ],
      },
      memory: "2 GB",
      cpu: "1 vCPU",
      architecture: "arm64",
      scaling: {
        cpuUtilization: 60,
        min: $app.stage === "production" ? 2 : 1,
        max: $app.stage === "production" ? 4 : 1,
      },
      capacity: $app.stage === "production" ? undefined : "spot",
      environment: {
        APP_ENV: "production",
        BETTER_AUTH_URL:
          $app.stage === "production"
            ? `https://api.reintersect.com`
            : `https://${$app.stage}.api-internal.corp.reintersect.com`,
        GIT_VERSION_HASH: `${$app.stage === "production" ? "" : `nonprod-${$app.stage}-`}${commitHash}`,
        APP_STAGE: $app.stage,
        MEILISEARCH_URL: $interpolate`http://${meiliLb.dnsName}`,
      },
      wait: true,
    });

    const wafAcl = new aws.wafv2.WebAcl("BackendServiceAlbWebAcl", {
      scope: "REGIONAL",
      defaultAction: { allow: {} },
      rules: [
        {
          name: "BlockMetricsPath",
          priority: 1,
          action: { block: {} },
          statement: {
            byteMatchStatement: {
              fieldToMatch: { uriPath: {} },
              positionalConstraint: "EXACTLY",
              searchString: "/metrics",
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
            metricName: "BlockMetricsPath",
            sampledRequestsEnabled: true,
          },
        },
        {
          name: "BlockHealthPath",
          priority: 2,
          action: { block: {} },
          statement: {
            byteMatchStatement: {
              fieldToMatch: { uriPath: {} },
              positionalConstraint: "EXACTLY",
              searchString: "/healthz",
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
            metricName: "BlockHealthPath",
            sampledRequestsEnabled: true,
          },
        },
        {
          name: "BlockZeroPrefix",
          priority: 3,
          action: { block: {} },
          statement: {
            byteMatchStatement: {
              fieldToMatch: { uriPath: {} },
              positionalConstraint: "STARTS_WITH",
              searchString: "/zero/",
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
            metricName: "BlockZeroPrefix",
            sampledRequestsEnabled: true,
          },
        },
      ],
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockMetricsZeroPaths",
        sampledRequestsEnabled: true,
      },
    });

    if (!$app.stage.startsWith("local")) {
      backendService.nodes.loadBalancer.arn.apply((arn) => {
        new aws.wafv2.WebAclAssociation("BackendServiceAlbWebAclAssociation", {
          resourceArn: arn,
          webAclArn: wafAcl.arn,
        });
      });
    }

    const commonEnv = {
      ZERO_PUSH_URL: $interpolate`http://${lb.dnsName}/zero/push`,
      ZERO_GET_QUERIES_URL: $interpolate`http://${lb.dnsName}/zero/queries`,
      ZERO_UPSTREAM_DB: conn.value,
      ZERO_CVR_DB: conn.value,
      ZERO_CHANGE_DB: conn.value,
      ZERO_REPLICA_FILE: "sync-replica.db",
      ZERO_IMAGE_URL: `rocicorp/zero:${zeroVersion}`,
      ZERO_CVR_MAX_CONNS: "10",
      ZERO_UPSTREAM_MAX_CONNS: "10",
      ZERO_AUTH_JWKS_URL: $interpolate`http://${lb.dnsName}/auth/jwks`,
    };

    const replicationManager = new sst.aws.Service("ReplicationManager", {
      cluster,
      cpu: $app.stage === "production" ? "2 vCPU" : "0.5 vCPU",
      memory: $app.stage === "production" ? "4 GB" : "1 GB",
      architecture: "arm64",
      image: commonEnv.ZERO_IMAGE_URL,
      link: [replicationBucket],
      wait: true,
      health: {
        command: ["CMD-SHELL", "curl -f http://localhost:4849/ || exit 1"],
        interval: "5 seconds",
        retries: 3,
        startPeriod: "300 seconds",
      },
      environment: {
        ...commonEnv,
        ZERO_LITESTREAM_BACKUP_URL: $interpolate`s3://${replicationBucket.name}/backup`,
        ZERO_NUM_SYNC_WORKERS: "0",
      },
      loadBalancer: {
        public: false,
        ports: [
          {
            listen: "80/http",
            forward: "4849/http",
          },
        ],
      },
      transform: {
        service: {
          healthCheckGracePeriodSeconds: 600,
        },
        target: {
          healthCheck: {
            enabled: true,
            path: "/keepalive",
            protocol: "HTTP",
            interval: 5,
            healthyThreshold: 2,
            timeout: 3,
          },
        },
      },
    });

    const viewSyncer = new sst.aws.Service("ViewSyncer", {
      cluster,
      cpu: "1 vCPU",
      memory: "2 GB",
      architecture: "arm64",
      storage: $app.stage === "production" ? "50 GB" : "20 GB",
      image: commonEnv.ZERO_IMAGE_URL,
      link: [replicationBucket],
      health: {
        command: ["CMD-SHELL", "curl -f http://localhost:4848/ || exit 1"],
        interval: "5 seconds",
        retries: 3,
        startPeriod: "300 seconds",
      },
      environment: {
        ...commonEnv,
        ZERO_CHANGE_STREAMER_URI: replicationManager.url,
      },
      loadBalancer: {
        domain: {
          name:
            $app.stage === "production"
              ? "panopticon.reintersect.com"
              : `${$app.stage}.panopticon-internal.corp.reintersect.com`,
          dns: sst.cloudflare.dns({
            zone: "2e0017657aa2c9b3af24548d27f67218",
          }),
        },
        ports: [
          {
            listen: "443/https",
            forward: "4848/http",
          },
          {
            listen: "80/http",
            redirect: "443/https",
          },
        ],
      },
      logging: {
        retention: "1 month",
      },
      scaling: {
        cpuUtilization: 60,
        min: $app.stage === "production" ? 2 : 1,
        max: $app.stage === "production" ? 4 : 1,
      },
      transform: {
        service: {
          healthCheckGracePeriodSeconds: 600,
        },
        target: {
          healthCheck: {
            enabled: true,
            path: "/keepalive",
            protocol: "HTTP",
            interval: 5,
            healthyThreshold: 2,
            timeout: 3,
          },
          stickiness: {
            enabled: true,
            type: "lb_cookie",
            cookieDuration: 120,
          },
        },
      },
    });
  },
});
