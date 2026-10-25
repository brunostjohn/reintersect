import { EMBEDDING_DIMS, type Embedding } from "@reintersect/voice";
import { Schema } from "effect";

export const EmbeddingSchema = Schema.Array(Schema.Finite).pipe(Schema.itemsCount(EMBEDDING_DIMS));

export const EmbeddingTextSchema = Schema.parseJson(EmbeddingSchema);

export const vectorLiteral = (embedding: Embedding) => `[${embedding.join(",")}]`;
