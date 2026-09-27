export interface WebPageSection {
  readonly index: number;
  readonly label: string;
  readonly text: string;
  readonly charCount: number;
}

export interface DerivedWebPageParts {
  readonly version: number;
  readonly sections: ReadonlyArray<WebPageSection>;
}
