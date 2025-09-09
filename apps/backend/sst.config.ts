/* eslint-disable */
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "reintersect-backend",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "aws",
      providers: {
        aws: {
          profile: input.stage === "production" ? "reintersect-prod" : "reintersect-dev",
        },
        cloudflare: "6.8.0",
      },
    };
  },
  async run() {
    const aiKey = new sst.Secret("AI_KEY");
    const aiProvider = new sst.Secret("AI_PROVIDER", "openrouter");
    const aiSummaryModel = new sst.Secret("AI_SUMMARY_MODEL", "openai/gpt-4o-mini-2024-07-18");
    const betterAuthSecret = new sst.Secret("BETTER_AUTH_SECRET");
    const featurebaseJwtSecret = new sst.Secret("FEATUREBASE_JWT_SECRET");
    const featurebaseHashKey = new sst.Secret("FEATUREBASE_USER_HASH_KEY");
    const googleClientId = new sst.Secret("GOOGLE_CLIENT_ID");
    const googleClientSecret = new sst.Secret("GOOGLE_CLIENT_SECRET");
    const intercomApiSecret = new sst.Secret("INTERCOM_API_SECRET");
    const intercomHmacKey = new sst.Secret("INTERCOM_HMAC_KEY");
    const novuSecretKey = new sst.Secret("NOVU_SECRET_KEY");
    const posthogApiToken = new sst.Secret("POSTHOG_API_TOKEN");
    const resendApiKey = new sst.Secret("RESEND_API_KEY");
    const sentryDsn = new sst.Secret("SENTRY_DSN");
    const sentryOrg = new sst.Secret("SENTRY_ORG");
    const sentryProjectId = new sst.Secret("SENTRY_PROJECT_ID");
    const stripeSecretKey = new sst.Secret("STRIPE_SECRET_KEY");
    const stripeWebhookSecret = new sst.Secret("STRIPE_WEBHOOK_SECRET");
    const triggerSecretKey = new sst.Secret("TRIGGER_SECRET_KEY");

    const apollo = new sst.aws.Bucket("ApolloBucket");
    const aphrodite = new sst.aws.Bucket("AphroditeBucket");

    const vpc = new sst.aws.Vpc("BackendVPC");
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
        port: 5432,
      },
    });
    const cluster = new sst.aws.Cluster("BackendCluster", { vpc });

    const { execSync } = await import("child_process");
    const zeroVersion = execSync(
      "cat ../../pnpm-workspace.yaml | yq '.catalog[\"@rocicorp/zero\"]'"
    )
      .toString()
      .trim();

    const commitHash = execSync("git rev-parse HEAD").toString().trim();

    const replicationBucket = new sst.aws.Bucket("ReplicationBucket");

    const conn = new sst.Secret(
      "ZERO_POSTGRES_CONNECTION_STRING",
      $interpolate`postgres://${database.username}:${database.password}@${database.host}:${database.port}/${database.database}`
    );

    const backendService = new sst.aws.Service("BackendService", {
      dev: {
        url: "http://localhost:3000",
        command: "bun run --watch src/index.ts",
      },
      link: [
        redis,
        database,
        apollo,
        aphrodite,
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
        novuSecretKey,
        posthogApiToken,
        resendApiKey,
        sentryDsn,
        sentryOrg,
        sentryProjectId,
        stripeSecretKey,
        stripeWebhookSecret,
        triggerSecretKey,
      ],
      cluster,
      image: {
        context: "../../",
        dockerfile: "apps/backend/Dockerfile",
      },
      health: {
        command: ["CMD-SHELL", "curl -f http://localhost:3000/healthz/ || exit 1"],
        interval: "30 seconds",
        timeout: "5 seconds",
        retries: 3,
        startPeriod: "10 seconds",
      },
      transform: {
        target: {
          stickiness: {
            enabled: true,
            type: "lb_cookie",
            cookieDuration: 120,
          },
        },
      },
      loadBalancer: {
        domain: {
          name:
            $app.stage === "production"
              ? "api.reintersect.com"
              : `${$app.stage}.api-internal.corp.reintersect.com`,
          dns: sst.cloudflare.dns(),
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
      },
      wait: true,
    });

    const commonEnv = {
      ZERO_PUSH_URL: $interpolate`${backendService.url}/zero/push`,
      ZERO_GET_QUERIES_URL: $interpolate`${backendService.url}/zero/queries`,
      ZERO_UPSTREAM_DB: conn.value,
      ZERO_CVR_DB: conn.value,
      ZERO_CHANGE_DB: conn.value,
      ZERO_REPLICA_FILE: "sync-replica.db",
      ZERO_IMAGE_URL: `rocicorp/zero:${zeroVersion}`,
      ZERO_CVR_MAX_CONNS: "10",
      ZERO_UPSTREAM_MAX_CONNS: "10",
      ZERO_AUTH_JWKS_URL: $interpolate`${backendService.url}/auth/jwks`,
    };

    const replicationManager = new sst.aws.Service("ReplicationManager", {
      cluster,
      cpu: "0.5 vCPU",
      memory: "1 GB",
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
          dns: sst.cloudflare.dns(),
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

    new sst.x.DevCommand("ZeroCache", {
      dev: {
        command:
          "pnpm zero-cache-dev --schema-path src/zeroSchema.ts --auth-jwks-url http://localhost:3000/auth/jwks --get-queries-url http://localhost:3000/zero/queries --push-url http://localhost:3000/zero/push",
      },
      link: [backendService],
      environment: {
        ZERO_REPLICA_FILE: "/tmp/sync-replica.db",
        ZERO_UPSTREAM_DB: commonEnv.ZERO_UPSTREAM_DB,
      },
    });

    // Permissions deployment
    // Note: this setup requires your CI/CD pipeline to have access to your
    // Postgres database. If you do not want to do this, you can also use
    // `npx zero-deploy-permissions --output-format=sql` during build to
    // generate a permissions.sql file, then run that file as part of your
    // deployment within your VPC. See hello-zero-solid for an example:
    // https://github.com/rocicorp/hello-zero-solid/blob/main/sst.config.ts#L141
    // new sst.x..local.Command(
    //   "zero-deploy-permissions",
    //   {
    //     create: `npx zero-deploy-permissions -p ../../src/schema.ts`,
    //     triggers: [Date.now()],
    //     environment: {
    //       ZERO_UPSTREAM_DB: commonEnv.ZERO_UPSTREAM_DB,
    //     },
    //   },
    //   // after the view-syncer is deployed.
    //   { dependsOn: viewSyncer }
    // );
  },
});
