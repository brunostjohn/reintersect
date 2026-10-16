import type { ConnectedToolExecuteCatalogService } from "./types";
import { Context } from "effect";

export class ConnectedToolExecuteCatalog extends Context.Tag(
  "@reintersect/effect/connectedTools/ConnectedToolExecuteCatalog",
)<ConnectedToolExecuteCatalog, ConnectedToolExecuteCatalogService>() {}
