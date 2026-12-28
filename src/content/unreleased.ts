/**
 * Work that is not out yet lives in files that are never committed. A build
 * whose output is published sets PUBLIC_VIEW=1 and leaves them out.
 */
export function unreleased<T>(files: Record<string, { default: T }>): T[] {
  return import.meta.env.PUBLIC_VIEW === '1' ? [] : Object.values(files).map((file) => file.default);
}
