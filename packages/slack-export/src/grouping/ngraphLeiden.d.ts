declare module "ngraph.leiden" {
  import type { Graph, NodeId } from "ngraph.graph";

  export interface DetectClustersOptions {
    readonly quality?: "cpm" | "modularity";
    readonly resolution?: number;
    readonly randomSeed?: number;
    readonly maxLevels?: number;
  }

  export interface Clusters {
    readonly getClass: (nodeId: NodeId) => number;
  }

  export function detectClusters(graph: Graph, options?: DetectClustersOptions): Clusters;
}
