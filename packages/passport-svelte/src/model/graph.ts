import type { SceneEdges } from "#types.ts";

export const buildAdjacency = (count: number, edges: Pick<SceneEdges, "source" | "target">) => {
  const { source, target } = edges;
  const offsets = new Uint32Array(count + 1);

  for (const edge of source.keys()) {
    if (source[edge] === target[edge]) continue;

    offsets[source[edge] + 1] += 1;
    offsets[target[edge] + 1] += 1;
  }

  for (const node of offsets.keys()) {
    if (node > 0) offsets[node] += offsets[node - 1];
  }

  const cursor = offsets.slice(0, count);
  const neighbours = new Uint32Array(offsets[count]);
  const edgeOf = new Uint32Array(offsets[count]);

  for (const edge of source.keys()) {
    const from = source[edge];
    const to = target[edge];

    if (from === to) continue;

    neighbours[cursor[from]] = to;
    edgeOf[cursor[from]] = edge;
    cursor[from] += 1;
    neighbours[cursor[to]] = from;
    edgeOf[cursor[to]] = edge;
    cursor[to] += 1;
  }

  return { offsets, neighbours, edgeOf };
};
