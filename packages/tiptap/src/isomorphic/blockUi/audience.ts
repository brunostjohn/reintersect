import { HashSet } from "effect";
import { BLOCK_UI_AUDIENCE_NODES, BLOCK_UI_FLOW_PARENTS } from "./names.ts";

const AUDIENCE_NODES = HashSet.fromIterable<string>(BLOCK_UI_AUDIENCE_NODES);
const FLOW_PARENTS = HashSet.fromIterable<string>(BLOCK_UI_FLOW_PARENTS);

export const acceptsAudience = (type: string, parent: string) =>
  HashSet.has(AUDIENCE_NODES, type) && HashSet.has(FLOW_PARENTS, parent);
