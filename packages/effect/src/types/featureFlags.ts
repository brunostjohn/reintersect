export type FeatureFlagsAndTypes = {
  agents: { type: boolean; payload: never };
  agentsType: { type: "base" | "withCoding" | undefined; payload: never };
  agentsWorkingLineRetarded: { type: boolean; payload: never };
  decisions: { type: boolean; payload: never };
  "vercel-sandbox-coding-agent": { type: boolean; payload: never };
};
