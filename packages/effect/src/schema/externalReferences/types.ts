export interface ExternalReferenceProvider<Target extends { readonly provider: string }> {
  readonly name: Target["provider"];
  readonly parseUrl: (value: string) => (Target & { readonly url: string }) | undefined;
  readonly parseIdentifier: (value: string) => Target | undefined;
}
