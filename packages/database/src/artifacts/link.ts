export interface LinkArtifactData {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
  integration: {
    type: "composio";
    providerSlug: string;
  };
}
