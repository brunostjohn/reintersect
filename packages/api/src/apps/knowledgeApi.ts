import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "@effect/platform";
import {
  ReintersectAppMemoriesCreateError,
  ReintersectAppSearchObjectsRemoveError,
  ReintersectAppSearchObjectsUpsertError,
} from "./knowledgeErrors";
import { ReintersectAppCreateMemoryPayloadSchema } from "./memories";
import {
  ReintersectAppSearchObjectPathSchema,
  ReintersectAppSearchObjectSchema,
  ReintersectAppUpsertSearchObjectPayloadSchema,
} from "./search";
import { ReintersectAppInstallMiddleware } from "./server";

export const ReintersectAppSearchObjectsApi = HttpApiGroup.make("searchObjects")
  .add(
    HttpApiEndpoint.put("upsert", "/v0/search/objects")
      .setPayload(ReintersectAppUpsertSearchObjectPayloadSchema)
      .addSuccess(ReintersectAppSearchObjectSchema)
      .addError(ReintersectAppSearchObjectsUpsertError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.del("remove", "/v0/search/objects/:kind/:externalId")
      .setPath(ReintersectAppSearchObjectPathSchema)
      .addSuccess(HttpApiSchema.NoContent)
      .addError(ReintersectAppSearchObjectsRemoveError)
      .middleware(ReintersectAppInstallMiddleware),
  );

export const ReintersectAppMemoriesApi = HttpApiGroup.make("memories").add(
  HttpApiEndpoint.post("create", "/v0/memories")
    .setPayload(ReintersectAppCreateMemoryPayloadSchema)
    .addSuccess(HttpApiSchema.Accepted)
    .addError(ReintersectAppMemoriesCreateError)
    .middleware(ReintersectAppInstallMiddleware),
);
