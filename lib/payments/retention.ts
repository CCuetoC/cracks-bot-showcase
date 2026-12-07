export const VOUCHER_IMAGE_RETENTION_DAYS = 45;

export function getVoucherImageRetentionCutoff(now = new Date()) {
  return new Date(now.getTime() - VOUCHER_IMAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
