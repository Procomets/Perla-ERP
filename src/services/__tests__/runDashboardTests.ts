import { runDashboardTests } from './businessDashboardService.test';

async function main() {
  try {
    await runDashboardTests();
    (globalThis as any).process?.exit(0);
  } catch (err) {
    console.error('Dashboard test suite failed:', err);
    (globalThis as any).process?.exit(1);
  }
}

main();
