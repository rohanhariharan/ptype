export const defaults = {
  retries: 3,
  timeout: 1000,
  headers: { accept: 'json', lang: 'en' },
};

export function merge(base, override) {
  Object.assign(base, override);
  return base;
}
