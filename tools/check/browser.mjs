import { chromium } from 'playwright';
// Launch real Chrome with GPU enabled. uncapped=true removes vsync so frame time can be measured.
export async function launch({ headless = true, uncapped = false } = {}) {
  // Close the browser before any outer timeout can orphan it: a leaked one keeps rendering and ruins every measurement
  const limit = +(process.env.LIMIT ?? 100) * 1000, b = await chromium.launch({ channel: 'chrome', headless, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
  setTimeout(async () => { console.log('FAIL time limit reached'); await b.close().catch(() => {}); process.exit(2); }, limit).unref(); return b;
}
