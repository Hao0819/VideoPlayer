/**
 * Sizes, in the units a person reads rather than bytes.
 *
 * One decimal from a gigabyte up, whole numbers below it: the difference
 * between 1.4 GB and 1.5 GB is worth seeing, the difference between 431 MB
 * and 432 MB is not.
 */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / 1024 / 1024)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
