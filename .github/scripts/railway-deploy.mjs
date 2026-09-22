import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import {
  Array,
  Config,
  Effect,
  Match,
  Option,
  ParseResult,
  pipe,
  Redacted,
  Schedule,
  Schema,
} from "effect";

const RAILWAY_ENDPOINT = "https://backboard.railway.com/graphql/v2";

const UPDATE_SERVICE_MUTATION = `mutation ServiceInstanceUpdate($serviceId: String!, $environmentId: String!, $input: ServiceInstanceUpdateInput!) {
  serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: $input)
}`;

const DEPLOY_SERVICE_MUTATION = `mutation ServiceInstanceDeployV2($serviceId: String!, $environmentId: String!) {
  serviceInstanceDeployV2(serviceId: $serviceId, environmentId: $environmentId)
}`;

const REDEPLOY_SERVICE_MUTATION = `mutation ServiceInstanceRedeploy($serviceId: String!, $environmentId: String!) {
  serviceInstanceRedeploy(serviceId: $serviceId, environmentId: $environmentId)
}`;

const PROJECT_TOKEN_QUERY = "query { projectToken { projectId environmentId } }";

const UPSERT_SHARED_VARIABLE_MUTATION = `mutation VariableCollectionUpsert($input: VariableCollectionUpsertInput!) {
  variableCollectionUpsert(input: $input)
}`;

const GRAPHQL_ERROR_RESPONSE_SCHEMA = Schema.Struct({
  errors: Schema.Array(Schema.Struct({ message: Schema.optional(Schema.String) })),
});
const NON_EMPTY_STRING_SCHEMA = Schema.String.pipe(
  Schema.nonEmptyString({ message: () => "must not be empty" }),
);
const graphQLResponseSchema = (dataSchema) =>
  Schema.Union(GRAPHQL_ERROR_RESPONSE_SCHEMA, Schema.Struct({ data: dataSchema }));
const UPDATE_RESPONSE_SCHEMA = graphQLResponseSchema(
  Schema.Struct({ serviceInstanceUpdate: Schema.Boolean }),
);
const DEPLOY_RESPONSE_SCHEMA = graphQLResponseSchema(
  Schema.Struct({ serviceInstanceDeployV2: NON_EMPTY_STRING_SCHEMA }),
);
const REDEPLOY_RESPONSE_SCHEMA = graphQLResponseSchema(
  Schema.Struct({ serviceInstanceRedeploy: Schema.Boolean }),
);
const PROJECT_TOKEN_RESPONSE_SCHEMA = graphQLResponseSchema(
  Schema.Struct({
    projectToken: Schema.Struct({
      environmentId: NON_EMPTY_STRING_SCHEMA,
      projectId: NON_EMPTY_STRING_SCHEMA,
    }),
  }),
);
const UPSERT_SHARED_VARIABLE_RESPONSE_SCHEMA = graphQLResponseSchema(
  Schema.Struct({ variableCollectionUpsert: Schema.Boolean }),
);

const RELEASE_SHA_SCHEMA = Schema.String.pipe(
  Schema.pattern(/^[0-9a-f]{40}$/u, { message: () => "must be a full Git SHA" }),
);
const POSITIVE_INTEGER_SCHEMA = Schema.Number.pipe(
  Schema.int({ message: () => "must be an integer" }),
  Schema.positive({ message: () => "must be positive" }),
);
const RAILWAY_DEPLOY_INPUT_SCHEMA = Schema.Struct({
  environmentId: NON_EMPTY_STRING_SCHEMA,
  image: NON_EMPTY_STRING_SCHEMA,
  region: NON_EMPTY_STRING_SCHEMA,
  releaseSha: RELEASE_SHA_SCHEMA,
  replicas: POSITIVE_INTEGER_SCHEMA,
  serviceId: NON_EMPTY_STRING_SCHEMA,
}).pipe(
  Schema.filter(
    ({ image, releaseSha }) =>
      /@sha256:[0-9a-f]{64}$/u.test(image) ||
      image.endsWith(`:${releaseSha}`) ||
      image.endsWith(`:sha-${releaseSha}`),
    {
      message: () => "IMAGE_REF must use a sha256 digest or a tag containing the full release SHA",
    },
  ),
);

const SHARED_VARIABLE_INPUT_SCHEMA = Schema.Struct({
  environmentId: NON_EMPTY_STRING_SCHEMA,
  name: NON_EMPTY_STRING_SCHEMA.pipe(
    Schema.pattern(/^[A-Z][A-Z0-9_]*$/u, {
      message: () => "must be an uppercase Railway variable name",
    }),
  ),
  value: NON_EMPTY_STRING_SCHEMA,
});

const RAILWAY_ACTION = Config.literal(
  "deploy",
  "redeploy",
  "set-shared-variable",
)("RAILWAY_ACTION").pipe(Config.withDefault("deploy"));

const RAILWAY_CONFIG = Config.all({
  environmentId: Config.nonEmptyString("ENVIRONMENT_ID"),
  image: Config.nonEmptyString("IMAGE_REF"),
  outputPath: Config.option(Config.nonEmptyString("GITHUB_OUTPUT")),
  projectToken: Config.redacted(Config.nonEmptyString("RAILWAY_PROJECT_TOKEN")),
  region: Config.nonEmptyString("REGION"),
  releaseSha: Config.nonEmptyString("RELEASE_SHA"),
  replicas: Config.integer("REPLICAS"),
  serviceId: Config.nonEmptyString("SERVICE_ID"),
});

const RAILWAY_REDEPLOY_CONFIG = Config.all({
  environmentId: Config.nonEmptyString("ENVIRONMENT_ID"),
  projectToken: Config.redacted(Config.nonEmptyString("RAILWAY_PROJECT_TOKEN")),
  serviceId: Config.nonEmptyString("SERVICE_ID"),
});

const RAILWAY_SHARED_VARIABLE_CONFIG = Config.all({
  environmentId: Config.nonEmptyString("ENVIRONMENT_ID"),
  name: Config.nonEmptyString("VARIABLE_NAME"),
  projectToken: Config.redacted(Config.nonEmptyString("RAILWAY_PROJECT_TOKEN")),
  value: Config.nonEmptyString("VARIABLE_VALUE"),
});

export class RailwayDeployError extends Schema.TaggedError("RailwayDeployError")(
  "RailwayDeployError",
  { message: Schema.String },
) {}

class RailwayDeploymentPending extends Schema.TaggedError("RailwayDeploymentPending")(
  "RailwayDeploymentPending",
  {},
) {}

const decodeInput = (schema, input) =>
  Schema.decodeUnknown(schema)(input).pipe(
    Effect.mapError(
      (error) =>
        new RailwayDeployError({
          message: ParseResult.TreeFormatter.formatErrorSync(error),
        }),
    ),
  );

const requestRailway = Effect.fn("railway.request")(function* ({
  projectToken,
  query,
  responseSchema,
  variables,
}) {
  const client = yield* HttpClient.HttpClient;

  const request = yield* HttpClientRequest.post(RAILWAY_ENDPOINT).pipe(
    HttpClientRequest.setHeader("Project-Access-Token", Redacted.value(projectToken)),
    HttpClientRequest.bodyJson({ query, variables }),
    Effect.mapError(() => new RailwayDeployError({ message: "Unable to encode Railway request." })),
  );
  const response = yield* client
    .execute(request)
    .pipe(Effect.mapError(() => new RailwayDeployError({ message: "Railway request failed." })));
  if (response.status < 200 || response.status >= 300)
    return yield* new RailwayDeployError({
      message: `Railway request failed with HTTP ${response.status}.`,
    });
  const unknownBody = yield* response.json.pipe(
    Effect.mapError(() => new RailwayDeployError({ message: "Railway returned invalid JSON." })),
  );
  const body = yield* Schema.decodeUnknown(responseSchema)(unknownBody).pipe(
    Effect.mapError(
      () => new RailwayDeployError({ message: "Railway returned an invalid response." }),
    ),
  );
  if ("errors" in body) {
    const messages = pipe(
      body.errors,
      Array.filterMap((error) => Option.fromNullable(error.message)),
    );
    return yield* new RailwayDeployError({
      message: `Railway GraphQL error${messages.length === 0 ? "." : `: ${messages.join("; ")}`}`,
    });
  }
  return body.data;
});

export const triggerRailwayDeploy = Effect.fn("railway.triggerDeploy")(function* ({
  environmentId,
  image,
  projectToken,
  region,
  releaseSha,
  replicas,
  serviceId,
}) {
  const input = yield* decodeInput(RAILWAY_DEPLOY_INPUT_SCHEMA, {
    environmentId,
    image,
    region,
    releaseSha,
    replicas,
    serviceId,
  });
  const tokenValue = Redacted.value(projectToken);
  const variables = {
    environmentId: input.environmentId,
    serviceId: input.serviceId,
  };

  return yield* Effect.gen(function* () {
    const updated = yield* requestRailway({
      projectToken,
      query: UPDATE_SERVICE_MUTATION,
      responseSchema: UPDATE_RESPONSE_SCHEMA,
      variables: {
        ...variables,
        input: {
          multiRegionConfig: { [input.region]: { numReplicas: input.replicas } },
          source: { image: input.image },
        },
      },
    });
    if (!updated.serviceInstanceUpdate)
      return yield* new RailwayDeployError({ message: "Railway did not confirm the update." });
    const deployed = yield* requestRailway({
      projectToken,
      query: DEPLOY_SERVICE_MUTATION,
      responseSchema: DEPLOY_RESPONSE_SCHEMA,
      variables,
    });
    return { deploymentId: deployed.serviceInstanceDeployV2, image: input.image };
  }).pipe(
    Effect.mapError(
      (error) =>
        new RailwayDeployError({
          message: error.message.replaceAll(tokenValue, "[redacted]"),
        }),
    ),
  );
});

export const triggerRailwayRedeploy = Effect.fn("railway.triggerRedeploy")(function* ({
  environmentId,
  projectToken,
  serviceId,
}) {
  const tokenValue = Redacted.value(projectToken);

  yield* Effect.gen(function* () {
    const redeployed = yield* requestRailway({
      projectToken,
      query: REDEPLOY_SERVICE_MUTATION,
      responseSchema: REDEPLOY_RESPONSE_SCHEMA,
      variables: { environmentId, serviceId },
    });
    if (!redeployed.serviceInstanceRedeploy)
      return yield* new RailwayDeployError({ message: "Railway did not confirm the redeploy." });
  }).pipe(
    Effect.mapError(
      (error) =>
        new RailwayDeployError({
          message: error.message.replaceAll(tokenValue, "[redacted]"),
        }),
    ),
  );
});

export const setRailwaySharedVariable = Effect.fn("railway.setSharedVariable")(function* ({
  environmentId,
  name,
  projectToken,
  value,
}) {
  const input = yield* decodeInput(SHARED_VARIABLE_INPUT_SCHEMA, { environmentId, name, value });
  const tokenValue = Redacted.value(projectToken);

  yield* Effect.gen(function* () {
    const scope = yield* requestRailway({
      projectToken,
      query: PROJECT_TOKEN_QUERY,
      responseSchema: PROJECT_TOKEN_RESPONSE_SCHEMA,
      variables: {},
    });
    if (scope.projectToken.environmentId !== input.environmentId)
      return yield* new RailwayDeployError({
        message: "The Railway project token belongs to a different environment.",
      });
    const upserted = yield* requestRailway({
      projectToken,
      query: UPSERT_SHARED_VARIABLE_MUTATION,
      responseSchema: UPSERT_SHARED_VARIABLE_RESPONSE_SCHEMA,
      variables: {
        input: {
          environmentId: input.environmentId,
          projectId: scope.projectToken.projectId,
          replace: false,
          skipDeploys: true,
          variables: { [input.name]: input.value },
        },
      },
    });
    if (!upserted.variableCollectionUpsert)
      return yield* new RailwayDeployError({
        message: `Railway did not confirm the shared variable ${input.name}.`,
      });
  }).pipe(
    Effect.mapError(
      (error) =>
        new RailwayDeployError({
          message: error.message.replaceAll(tokenValue, "[redacted]"),
        }),
    ),
  );
});

export const waitForRailwayDeployment = Effect.fn("railway.waitForDeployment")(function* ({
  deploymentId,
  projectToken,
}) {
  yield* Schema.decodeUnknown(NON_EMPTY_STRING_SCHEMA)(deploymentId);
  const responseSchema = graphQLResponseSchema(
    Schema.Struct({
      deployment: Schema.Struct({ id: NON_EMPTY_STRING_SCHEMA, status: Schema.String }),
    }),
  );
  const probe = Effect.gen(function* () {
    const result = yield* requestRailway({
      projectToken,
      responseSchema,
      query: "query PreviewDeployment($id: String!) { deployment(id: $id) { id status } }",
      variables: { id: deploymentId },
    }).pipe(
      Effect.timeoutFail({
        duration: "15 seconds",
        onTimeout: () =>
          new RailwayDeployError({ message: "Railway readiness request timed out." }),
      }),
    );
    if (result.deployment.id !== deploymentId)
      return yield* new RailwayDeployError({ message: "Railway returned a different deployment." });
    if (result.deployment.status === "SUCCESS") return result.deployment;
    if (["FAILED", "CRASHED", "REMOVED", "REMOVING", "SKIPPED"].includes(result.deployment.status))
      return yield* new RailwayDeployError({
        message: "The exact backend deployment failed before preview activation.",
      });
    return yield* new RailwayDeploymentPending();
  });

  return yield* probe.pipe(
    Effect.retry({
      while: (error) => error._tag === "RailwayDeploymentPending",
      schedule: Schedule.spaced("5 seconds").pipe(
        Schedule.jittered,
        Schedule.intersect(Schedule.recurs(120)),
      ),
    }),
    Effect.catchTag("RailwayDeploymentPending", () =>
      Effect.fail(
        new RailwayDeployError({ message: "Timed out waiting for the exact backend deployment." }),
      ),
    ),
  );
});

const writeOutputs = Effect.fn("railway.writeOutputs")((content, outputPath) => {
  if (outputPath === undefined || outputPath.length === 0)
    return Effect.sync(() => process.stdout.write(content));
  return Effect.tryPromise({
    try: () => appendFile(outputPath, content),
    catch: () => new RailwayDeployError({ message: "Unable to write GitHub Actions outputs." }),
  });
});

const runDeployCli = Effect.gen(function* () {
  const config = yield* RAILWAY_CONFIG.pipe(
    Effect.mapError((error) => new RailwayDeployError({ message: error.message })),
  );
  const result = yield* triggerRailwayDeploy({
    environmentId: config.environmentId,
    image: config.image,
    projectToken: config.projectToken,
    region: config.region,
    releaseSha: config.releaseSha,
    replicas: config.replicas,
    serviceId: config.serviceId,
  });
  yield* writeOutputs(
    `deployment_id=${result.deploymentId}\ntarget_image=${result.image}\n`,
    Option.getOrUndefined(config.outputPath),
  );
  return result;
});

const runRedeployCli = Effect.gen(function* () {
  const config = yield* RAILWAY_REDEPLOY_CONFIG.pipe(
    Effect.mapError((error) => new RailwayDeployError({ message: error.message })),
  );

  yield* triggerRailwayRedeploy({
    environmentId: config.environmentId,
    projectToken: config.projectToken,
    serviceId: config.serviceId,
  });
});

const runSetSharedVariableCli = Effect.gen(function* () {
  const config = yield* RAILWAY_SHARED_VARIABLE_CONFIG.pipe(
    Effect.mapError((error) => new RailwayDeployError({ message: error.message })),
  );

  yield* setRailwaySharedVariable({
    environmentId: config.environmentId,
    name: config.name,
    projectToken: config.projectToken,
    value: config.value,
  });
});

export const runCli = Effect.gen(function* () {
  const action = yield* RAILWAY_ACTION.pipe(
    Effect.mapError((error) => new RailwayDeployError({ message: error.message })),
  );

  return yield* Match.value(action).pipe(
    Match.when("redeploy", () => runRedeployCli),
    Match.when("set-shared-variable", () => runSetSharedVariableCli),
    Match.orElse(() => runDeployCli),
  );
});

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  await runCli.pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.catchAll((error) =>
      Effect.sync(() => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      }),
    ),
    Effect.runPromise,
  );
}
