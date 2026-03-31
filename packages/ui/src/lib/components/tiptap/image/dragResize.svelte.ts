import type { ElementDimensions, ResizeDirection } from "./utils";

interface DragResizeProps {
  initialWidth: number;
  initialHeight: number;
  contentWidth: number;
  contentHeight: number;
  gridInterval: number;
  minWidth: number;
  minHeight: number;
  maxWidth: number;
  onDimensionsChange?: (dimensions: ElementDimensions) => void;
}

export class DragResize {
  #dimensions = $state<ElementDimensions>();

  #boundaryWidth = $state(Infinity);

  #resizeOrigin = $state(0);

  #resizeDirection = $state<ResizeDirection | undefined>();

  #initialDimensions = $state<ElementDimensions>();

  #getFn: () => DragResizeProps;

  #currentWidth;

  #currentHeight;

  constructor(getFn: () => DragResizeProps) {
    this.#getFn = getFn;
    this.#currentWidth = $derived(Math.max(this.#dimensions!.width, this.#getFn().minWidth));
    this.#currentHeight = $derived(Math.max(this.#dimensions!.height, this.#getFn().minHeight));

    this.#dimensions = {
      width: Math.max(this.#getFn().initialWidth ?? this.#getFn().minWidth, this.#getFn().minWidth),
      height: Math.max(
        this.#getFn().initialHeight ?? this.#getFn().minHeight,
        this.#getFn().minHeight,
      ),
    };
    this.#initialDimensions = this.#dimensions;

    const handlePointerMove = (event: PointerEvent) => {
      event.preventDefault();
      const movementDelta = () =>
        (this.#resizeDirection === "left"
          ? this.#resizeOrigin - event.pageX
          : event.pageX - this.#resizeOrigin) * 2;
      const gridUnitWidth = () => (this.#getFn().gridInterval / 100) * this.#boundaryWidth;
      const proposedWidth = () => this.#getFn().initialWidth! + movementDelta();
      const alignedWidth = () => Math.round(proposedWidth() / gridUnitWidth()) * gridUnitWidth();
      const finalWidth = () => this.#widthConstraint(alignedWidth(), this.#boundaryWidth);
      const aspectRatio = () =>
        this.#getFn().contentHeight && this.#getFn().contentWidth
          ? this.#getFn().contentHeight / this.#getFn().contentWidth
          : 1;

      this.#dimensions = {
        width: Math.max(finalWidth(), this.#getFn().minWidth),
        height: Math.max(
          this.#getFn().contentWidth
            ? finalWidth() * aspectRatio()
            : (this.#getFn().contentHeight ?? this.#getFn().minHeight),
          this.#getFn().minHeight,
        ),
      };
    };

    const handlePointerUp = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();

      this.#resizeOrigin = 0;
      this.#resizeDirection = undefined;
      this.#getFn().onDimensionsChange?.(this.#dimensions!);
    };

    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.#dimensions = {
          width: Math.max(this.#getFn().initialWidth, this.#getFn().minWidth),
          height: Math.max(this.#getFn().initialHeight, this.#getFn().minHeight),
        };
        this.#resizeDirection = undefined;
      }
    };

    $effect(() => {
      if (this.#resizeDirection) {
        document.addEventListener("keydown", handleKeydown);
        document.addEventListener("pointermove", handlePointerMove);
        document.addEventListener("pointerup", handlePointerUp);

        return () => {
          document.removeEventListener("keydown", handleKeydown);
          document.removeEventListener("pointermove", handlePointerMove);
          document.removeEventListener("pointerup", handlePointerUp);
        };
      }
    });
  }

  #widthConstraint(proposedWidth: number, maxAllowedWidth: number) {
    const effectiveMinWidth = Math.max(
      this.#getFn().minWidth,
      Math.min(
        this.#getFn().contentWidth ?? this.#getFn().minWidth,
        (this.#getFn().gridInterval / 100) * maxAllowedWidth,
      ),
    );
    return Math.min(maxAllowedWidth, Math.max(proposedWidth, effectiveMinWidth));
  }

  initiateResize = (direction: ResizeDirection) => (event: PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();

    this.#boundaryWidth = this.#getFn().maxWidth;
    this.#initialDimensions = {
      width: Math.max(
        this.#widthConstraint(this.#dimensions!.width, this.#getFn().maxWidth),
        this.#getFn().minWidth,
      ),
      height: Math.max(this.#dimensions!.height, this.#getFn().minHeight),
    };
    this.#resizeOrigin = event.pageX;
    this.#resizeDirection = direction;
  };

  get isResizing() {
    return !!this.#resizeDirection;
  }

  updateDimensions(update: (oldDimensions: ElementDimensions) => ElementDimensions) {
    this.#dimensions = update(this.#dimensions!);
  }

  get currentWidth() {
    return this.#currentWidth;
  }

  get currentHeight() {
    return this.#currentHeight;
  }
}

export const useDragResize = (props: () => DragResizeProps) => new DragResize(props);
