export class FileUploadContext {
  isDragging = $state(false);
  inputRef = $state<HTMLInputElement | null>(null);
  #multiple = $state(true);
  #disabled = $state(false);
  #multipleAccessor = $state<(() => boolean) | undefined>(undefined);
  #disabledAccessor = $state<(() => boolean) | undefined>(undefined);

  constructor(multiple = true, disabled = false) {
    this.#multiple = multiple;
    this.#disabled = disabled;
  }

  static fromAccessors(options: { multiple: () => boolean; disabled: () => boolean }) {
    const context = new FileUploadContext();
    context.#multipleAccessor = options.multiple;
    context.#disabledAccessor = options.disabled;
    return context;
  }

  get multiple() {
    return this.#multipleAccessor?.() ?? this.#multiple;
  }

  set multiple(value: boolean) {
    this.#multipleAccessor = undefined;
    this.#multiple = value;
  }

  get disabled() {
    return this.#disabledAccessor?.() ?? this.#disabled;
  }

  set disabled(value: boolean) {
    this.#disabledAccessor = undefined;
    this.#disabled = value;
  }
}
