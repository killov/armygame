import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile();

export default defineConfig({
  testDir: 'tests/cloud',
  timeout: 120_000,
  workers: 1,
  use: { baseURL: process.env.QA_BASE_URL ?? process.env.BASE_URL ?? 'http://localhost:3000' },
});
