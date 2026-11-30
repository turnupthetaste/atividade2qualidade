import { defineConfig, devices } from '@playwright/test';

// Configuração dos testes E2E da interface atividade/ (cadastro de alunos).
// A suíte do Laboratório REST continua em playwright.config.ts.
export default defineConfig({
  testDir: './e2e-atividade',
  outputDir: './test-results/atividade',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-atividade' }]],
  use: {
    baseURL: 'http://127.0.0.1:18081',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
