// Makes the browser icons and the picture for shared links: node scripts/brand/icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const web = path.join(import.meta.dirname, '../../apps/web'), brand = path.join(web, 'public/brand');
const emblem = readFileSync(path.join(brand, 'emblem.svg'), 'utf8'), [, box, art] = emblem.match(/viewBox="([^"]+)">(.*)<\/svg>/s), [x, y, w, h] = box.split(' ').map(Number);
/** The A with the red blade on white: round = corner, part = how much of the square it fills. */
const tile = (round, part) => { const s = 100 * part / Math.max(w, h); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${round}" fill="#fff"/><g transform="translate(${(50 - (x + w / 2) * s).toFixed(3)} ${(50 - (y + h / 2) * s).toFixed(3)}) scale(${s.toFixed(4)})">${art}</g></svg>`; };
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const browser = await chromium.launch({ channel: 'chrome' });
async function shoot(html, width, height, options = {}) { const page = await browser.newPage({ viewport: { width, height } }); await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${html}`); await page.evaluate(() => document.fonts.ready); const shot = await page.screenshot({ omitBackground: true, ...options }); await page.close(); return shot; }
writeFileSync(path.join(web, 'app/icon.svg'), `${tile(18, .84)}\n`);
writeFileSync(path.join(web, 'app/apple-icon.png'), await shoot(tile(0, .72), 180, 180));
writeFileSync(path.join(brand, 'icon-192.png'), await shoot(tile(18, .82), 192, 192));
writeFileSync(path.join(brand, 'icon-512.png'), await shoot(tile(18, .82), 512, 512));
writeFileSync(path.join(brand, 'icon-maskable.png'), await shoot(tile(0, .56), 512, 512));
// favicon.ico: three sizes, each a PNG.
const sizes = [16, 32, 48], pngs = []; for (const s of sizes) pngs.push(await shoot(tile(s === 16 ? 10 : 16, .94), s, s));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
sizes.forEach((s, i) => { const o = 6 + 16 * i; head[o] = s; head[o + 1] = s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pngs[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pngs[i].length; });
writeFileSync(path.join(web, 'app/favicon.ico'), Buffer.concat([head, ...pngs]));
writeFileSync(path.join(web, 'app/opengraph-image.jpg'), await shoot(`<style>@font-face{font-family:M;src:url(${data(path.join(web, 'app/fonts/montserrat-700.woff'), 'font/woff')})}body{width:1200px;height:630px;overflow:hidden;position:relative;background:url(${data(path.join(brand, 'scene-wide.webp'), 'image/webp')}) center/cover;color:#fff;font:700 96px/1 M;text-align:center}.l{position:absolute;left:70px;top:0;background:#fff;border-radius:0 0 22px 22px;padding:26px 30px 20px;height:88px}h1{font-size:104px;letter-spacing:-3px;padding-top:150px}h1 span{color:#6fc6ff}p{font-size:42px;margin-top:18px}.g{position:absolute;left:200px;bottom:14px;width:800px}</style><img class="l" src="${data(path.join(brand, 'ars-green-steel.svg'), 'image/svg+xml')}"><h1>ARS Big <span>Day</span></h1><p>Spin &amp; Win</p><img class="g" src="${data(path.join(brand, 'poster-gifts.webp'), 'image/webp')}">`, 1200, 630, { type: 'jpeg', quality: 82, omitBackground: false }));
await browser.close();
