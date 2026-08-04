export class FileUploadContext {
  isDragging = $state(false);
  inputRef = $state<HTMLInputElement | null>(null);
  multiple = $state<boolean>(true);
  disabled = $state<boolean>(false);

  constructor(multiple = true, disabled = false) {
    this.multiple = multiple;
    this.disabled = disabled;
  }
}
