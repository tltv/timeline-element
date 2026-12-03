import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

// Rendering benchmarks: `npm run perf`. One browser (PERF_BROWSER=chromium|firefox|webkit,
// default chromium), one time zone, results printed to the console.
const browser = (process.env.PERF_BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';

export default defineConfig({
  test: {
    include: ['test/perf/**/*.perf.ts'],
    silent: false, // results are printed with console.log
    testTimeout: 120_000,
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      viewport: { width: 1600, height: 900 },
      instances: [{
        browser,
        provider: playwright({ contextOptions: { timezoneId: 'Europe/Helsinki', locale: 'en-US' } }),
      }],
    },
  },
});
