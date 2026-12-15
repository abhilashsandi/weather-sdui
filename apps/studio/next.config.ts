import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // For `next dev` only: opened at http://127.0.0.1, live updates would otherwise be blocked.
  allowedDevOrigins: ['127.0.0.1'],
  turbopack: { root: fileURLToPath(new URL('../..', import.meta.url)) },
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  // Stop `next dev` from writing AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
