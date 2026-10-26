export interface FormFileOptions {
  readonly field: string;
  readonly file: Blob;
  readonly fileName: string;
}

export const pathlessBlob = (file: Blob) => file.slice(0, file.size, file.type);

export const appendFormFile = (payload: FormData, { field, file, fileName }: FormFileOptions) =>
  payload.append(field, pathlessBlob(file), fileName);
