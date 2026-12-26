import { bench, expect, test } from '../helpers/bench.ts';

// Measured on a development computer. They catch a page that suddenly gets heavy; they are not the speed on GoDaddy.
test('pages: size and Core Web Vitals', async ({ page, as }, info) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3, 3, 3]], ['Mug', 'Cap', 'Car']);
  const cookie = as;
  const rows: Record<string, unknown>[] = [];
  const measure = async (path: string) => {
    await page.goto(path); await page.waitForLoadState('networkidle');
    rows.push({ path: path.replace(/C-\w+\/D-\w+/, '…'), ...await page.evaluate(() => new Promise<Record<string, number>>(done => {
      let lcp = 0, cls = 0;
      new PerformanceObserver(l => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(l => { for (const e of l.getEntries() as any) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[], nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      requestAnimationFrame(() => setTimeout(() => done({ ttfb: Math.round(nav.responseStart), lcp: Math.round(lcp), cls: Math.round(cls * 1000) / 1000, requests: files.length, kB: Math.round(files.reduce((n, f) => n + f.transferSize, nav.transferSize) / 1024) }), 100));
    })) });
  };
  await measure(`/c/${campaign.code}/${dealer.code}`); await measure('/admin/login');
  await cookie('SUPER_ADMIN');
  for (const path of ['/admin', '/admin/stock', '/admin/reports/customers']) await measure(path);
  await info.attach('speed.json', { body: JSON.stringify(rows, null, 1), contentType: 'application/json' });
  console.log(rows.map(r => JSON.stringify(r)).join('\n'));
  for (const r of rows) { expect(r.lcp, `${r.path} LCP`).toBeLessThan(2500); expect(r.cls, `${r.path} CLS`).toBeLessThan(0.1); expect(r.kB, `${r.path} size`).toBeLessThan(900); }
});
