interface BlockPathOptions {
  readonly parent: string;
  readonly group: string;
  readonly index: number;
}

export const blockPath = ({ parent, group, index }: BlockPathOptions) =>
  `${parent}/${group}${index}`;

export const listItemGroup = (index: number) => `i${index}:`;

export const stepGroup = (index: number) => `s${index}:`;

export const tabGroup = (index: number) => `t${index}:`;
