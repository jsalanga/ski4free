import { chromium } from 'playwright';
// Launch real Chrome with GPU enabled. uncapped=true removes vsync so frame time can be measured.
export async function launch({ headless = true, uncapped = false } = {}) {
  return chromium.launch({ channel: 'chrome', headless, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
}
