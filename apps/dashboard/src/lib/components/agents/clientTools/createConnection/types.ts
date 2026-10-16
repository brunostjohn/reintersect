export interface McpConnectionCardConnector {
  readonly name: string;
  readonly appId: string | null;
  readonly iconAssetId: string | null;
  readonly signIn?: { readonly host: string; readonly elsewhere: boolean };
}
