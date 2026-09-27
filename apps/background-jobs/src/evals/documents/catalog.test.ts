import { describe, expect, it } from "vitest";
import { decodeOpenRouterCatalog, documentsSummaryCandidates } from "#evals/documents/catalog";

const model = (id: string, prompt: string, completion: string, extra: object = {}) => ({
  id,
  context_length: 128_000,
  pricing: { prompt, completion },
  supported_parameters: ["structured_outputs", "response_format"],
  architecture: { input_modalities: ["text"], output_modalities: ["text"] },
  ...extra,
});

describe("documents candidate catalog", () => {
  it("keeps paid structured text models with enough context, cheapest first", () => {
    const catalog = decodeOpenRouterCatalog({
      data: [
        model("pricey/model", "0.000001", "0.000004"),
        model("cheap/model", "0.0000001", "0.0000004"),
        model("cheap/model:free", "0", "0"),
        model("short/context", "0.00000001", "0.00000001", { context_length: 8000 }),
        model("no/structured", "0.00000001", "0.00000001", { supported_parameters: ["tools"] }),
        model("image/only", "0.00000001", "0.00000001", {
          architecture: { output_modalities: ["image"] },
        }),
        model("router/auto", "-1", "-1"),
        { id: "broken/model" },
      ],
    });

    const candidates = documentsSummaryCandidates(catalog);

    expect(catalog.undecodedModels).toBe(1);
    expect(candidates.map((candidate) => candidate.id)).toEqual(["cheap/model", "pricey/model"]);
    expect(candidates[0]?.promptUsdPerMillion).toBeCloseTo(0.1);
    expect(candidates[0]?.completionUsdPerMillion).toBeCloseTo(0.4);
  });
});
