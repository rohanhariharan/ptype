import { defaults, merge } from './config.js';

export function load(env = {}) {
  const override = {};
  if (env.RETRIES !== undefined) override.retries = Number(env.RETRIES);
  if (env.TIMEOUT !== undefined) override.timeout = Number(env.TIMEOUT);
  if (env.ACCEPT !== undefined) override.headers = { accept: env.ACCEPT };
  return merge(defaults, override);
}
