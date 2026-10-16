export class WorkerEntrypoint<Env, Props> {
  protected readonly ctx: { readonly props: Props };
  protected readonly env: Env;

  constructor(ctx: { readonly props: Props }, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
