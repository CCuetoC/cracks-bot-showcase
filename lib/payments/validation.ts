export const MAX_PAYMENT_IMAGE_BYTES = 5 * 1024 * 1024;

export const PAYMENT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export function validatePaymentImage(input: {
  bytes: Uint8Array;
  mimeType: string;
}) {
  const mimeType = input.mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";

  if (!PAYMENT_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error("PAYMENT_IMAGE_TYPE_INVALID");
  }

  if (input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_PAYMENT_IMAGE_BYTES) {
    throw new Error("PAYMENT_IMAGE_SIZE_INVALID");
  }

  return {
    mimeType,
    byteSize: input.bytes.byteLength,
  };
}
