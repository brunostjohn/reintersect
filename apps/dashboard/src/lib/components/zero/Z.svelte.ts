import { Zero, type Schema, type ZeroOptions, type CustomMutatorDefs } from "@rocicorp/zero";

// This is the state of the Zero instance
// You can reset it on login or logout
export class Z<TSchema extends Schema, MD extends CustomMutatorDefs | undefined = undefined> {
  current: Zero<TSchema, MD> | null = $state(null);

  constructor(z_options: () => ZeroOptions<TSchema, MD>) {
    // watch(
    //   () => z_options,
    //   () => {
    //     console.log("ZERO OPTIONS IN Z", $state.snapshot(z_options()));
    //     this.build($state.snapshot(z_options()));
    //     return () => this.close();
    //   }
    // );
  }

  build(z_options: ZeroOptions<TSchema, MD>) {
    // Create new Zero instance
    this.current = new Zero<TSchema, MD>(z_options);
  }

  close() {
    if (this.current) {
      this.current.close();
    }
  }
}
