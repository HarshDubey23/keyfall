// The real page in Chromium, Firefox and WebKit: npm run e2e [engine]
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import * as playwright from 'playwright-core';

const html = readFileSync(new URL('../index.html', import.meta.url));
const engines = process.env.ENGINE ? process.env.ENGINE.split(',') : ['chromium', 'firefox', 'webkit'];
const SECRET = 'hunter2-SECRET', OTP = 'otpauth://totp/x?secret=JBSWY3DP';
const VAULT = `name,url,username,password,note\n${['paypal.com', 'namecheap.com', 'netflix.com'].map(s => `x,https://${s}/,me@gmail.com,${SECRET},${OTP}`).join('\n')}\nx,https://github.com/,me@my.dev,${SECRET},\nx,https://xbox.com/,me@outlook.com,${SECRET},\n"<img src=x onerror=window.pwned=1>",,"<svg/onload=window.pwned=1>@gmail.com",${SECRET},`;
const csv = (text, name = 'export.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

let server, url, leaks = [];
before(async () => {
  server = createServer((q, r) => { if (q.url === '/') r.setHeader('content-type', 'text/html').end(html); else { leaks.push(q.url); r.setHeader('access-control-allow-origin', '*').end('leak'); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server.close());

for (const engine of engines) test(engine, async t => {
  const browser = await playwright[engine].launch(engine === 'chromium' ? { args: ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'swiftshader'), '--enable-unsafe-swiftshader'] } : {});
  t.after(() => browser.close());
  // WebKit styles the inside of its own <select> inline and reports that against the page's policy. The menus still work.
  const open = async (options = {}, hash = '') => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', ...options })).newPage(), problems = [], requests = [];
    page.on('pageerror', e => problems.push(e.message)); page.on('console', m => m.type() === 'error' && !(engine === 'webkit' && /Refused to apply a stylesheet/.test(m.text())) && problems.push(m.text())); page.on('request', r => /^https?:/.test(r.url()) && r.url().split('#')[0] !== url && !r.url().endsWith('/favicon.ico') && requests.push(r.url()));
    await page.goto(url + hash); await page.locator('body.ready').waitFor({ timeout: 45000 }); t.after(() => page.context().close().catch(() => {})); return Object.assign(page, { problems, requests });
  };
  const gone = page => page.locator('#gone').textContent();
  const pull = async page => { await page.locator('#pull').focus(); await page.keyboard.press('Enter'); await page.locator('body[data-view=down]').waitFor(); };

  await t.test('Maya: hold, fall, tick a fix, hang back', async () => {
    const page = await open({ reducedMotion: 'no-preference' }), box = await page.locator('#pull').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.locator('body[data-view=down]').waitFor({ timeout: 30000 }); await page.mouse.up();
    assert.equal(await gone(page), '39 of 50 gone');
    assert.ok(await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 80) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(requestAnimationFrame); if (document.querySelector('#fix .side').getBoundingClientRect().bottom > document.querySelector('#lists').getBoundingClientRect().top) return false; } return true; }), 'the text beside the plan slides over the lists');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('#lists h3')].every(h => Math.abs(h.getBoundingClientRect().left - h.nextElementSibling.getBoundingClientRect().left) < 2)), 'a heading is cut off from its list');
    await page.locator('#plan input').first().check(); assert.equal(await gone(page), '31 of 50 gone'); assert.match(await page.locator('#after').textContent(), /39 would have fallen\. Now 31 would/);
    await page.locator('#back').click(); await page.locator('body[data-view=idle]').waitFor(); assert.match(await page.locator('#lead').textContent(), /can reset 31\./);
    assert.deepEqual(page.problems, []); assert.deepEqual(page.requests, []);
  });

  await t.test('a real export: right count, no secret kept, nothing injected', async () => {
    const page = await open(); await page.locator('#file').setInputFiles(csv(VAULT)); await page.locator('#msg').filter({ hasText: '6 logins read' }).waitFor();
    await pull(page); assert.equal(await gone(page), '5 of 6 gone'); assert.match(await page.locator('#how').textContent(), /my\.dev fell too, because Namecheap/);
    const held = await page.evaluate(() => document.documentElement.outerHTML.replace(/<script>[\s\S]*?<\/script>/g, '') + JSON.stringify([state.accounts, fileAccounts, fileAccounts.map(Object.values)]) + JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie);
    assert.ok(!held.includes(SECRET) && !held.includes('JBSWY3DP'), 'a secret survived the import'); assert.equal(await page.evaluate(() => window.pwned), undefined);
    assert.deepEqual(page.problems, []); assert.deepEqual(page.requests, []);
    await page.locator('#file').setInputFiles(csv('name,url,username,password\nNetflix,https://netflix.com,me@hotmail.com,x', 'Microsoft Edge Passwords.csv'));
    await page.locator('#msg').filter({ hasText: '1 login read' }).waitFor(); assert.equal(await page.locator('#vault').inputValue(), 'Microsoft');
  });

  await t.test('bad files: a reason, and the wall stays', async () => {
    const page = await open();
    for (const [file, want] of [[csv('{"encrypted":true}', 'vault.json'), /Export as CSV/], [csv(''), /Export as CSV/], [csv('url,username,password\n'), /no logins in it/], [csv('\u0000\u0001\u0002'.repeat(500), 'photo.jpg'), /Export as CSV/], [csv('x'.repeat(2e7 + 1)), /over 20 MB/]]) { await page.locator('#file').setInputFiles(file); await page.locator('#msg').filter({ hasText: want }).waitFor(); assert.match(await page.locator('#lead').textContent(), /Of her 50 accounts/); }
    assert.deepEqual(page.problems, []);
  });

  await t.test('no file, on a phone: tap, own domain, fall', async () => {
    const page = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, ...(engine !== 'firefox' && { isMobile: true }) }), name = n => page.locator('#names button', { hasText: new RegExp(`^${n}$`) });
    await page.locator('#mine').tap(); await name('Netflix').tap(); await name('Namecheap').tap(); await name('Spotify').tap(); await name('Spotify').tap();
    await page.locator('#box').selectOption('my own domain'); await page.locator('#domain').fill('maya.dev'); await name('GitHub').tap(); assert.equal(await page.locator('#tally').textContent(), '3 keys up');
    await page.locator('#done').tap(); assert.match(await page.locator('#lead').textContent(), /Of your 3 accounts, Google can reset 3/); await pull(page); assert.equal(await gone(page), '3 of 3 gone');
    await page.locator('#back').tap(); await page.locator('#mine').tap(); await name('WhatsApp').tap(); await page.locator('#box').selectOption('my phone number'); await name('Uber').tap(); await page.locator('#done').tap(); await page.locator('#root').selectOption('your carrier');
    assert.match(await page.locator('#lead').textContent(), /Of your 5 accounts, your carrier can reset 2/); await pull(page); assert.equal(await gone(page), '2 of 5 gone'); assert.match(await page.locator('#plan').textContent(), /a texted code isn’t the only way in/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scrolls sideways'); assert.deepEqual(page.problems, []);
  });

  await t.test('dare link, quick start, then a clip', async () => {
    const page = await open({ reducedMotion: 'no-preference' }, '#39-50-Google'), text = id => page.locator(id).textContent(); await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.sent = t; } } }));
    assert.match(await text('#lead'), /loses 39 of 50 accounts to Google/); await pull(page); assert.ok(await page.locator('#dare').isHidden(), 'Maya’s numbers are not yours to send');
    await page.locator('#try').click(); await page.locator('#usual').click(); assert.match(await text('#tally'), /^12 keys up/); assert.ok(await page.locator('#usual').isHidden()); await page.locator('#done').click(); await pull(page);
    assert.equal(await gone(page), '11 of 12 gone'); assert.match(await text('#how'), /worse than whoever sent you here, who loses 39 of 50/);
    await page.locator('#dare').click(); await page.locator('#dare', { hasText: 'Copied' }).waitFor(); assert.equal(await page.evaluate(() => window.sent), '11 of my 12 accounts go if Google locks me out. How many of yours?\nhttps://harshdubey23.github.io/keyfall/#11-12-Google');
    if (await page.evaluate(() => TYPE && !document.body.classList.contains('flat'))) {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.locator('#clip').click()]), bytes = readFileSync(await file.path());
      assert.ok(bytes.length > 3e5, `only ${bytes.length} bytes`); assert.ok(file.suggestedFilename() === 'keyfall.mp4' ? bytes.includes('ftyp') && bytes.includes('moov') : bytes.readUInt32BE(0) === 0x1a45dfa3, 'not a video'); await page.locator('body[data-view=down]').waitFor();
      await page.locator('#clip').click(); await page.locator('body[data-view=film]').waitFor(); await page.locator('#file').setInputFiles(csv(VAULT)); await page.locator('body[data-view=idle]').waitFor(); await page.waitForTimeout(500); // a new file in the middle of filming wins
      assert.match(await text('#lead'), /Of your 6 accounts/); await pull(page); assert.equal(await gone(page), '5 of 6 gone');
    } else assert.ok(await page.locator('#clip').isHidden(), 'offers a clip it cannot film');
    assert.deepEqual(page.problems, []); assert.deepEqual(page.requests, []);
  });

  await t.test('5,000 logins', async () => {
    const page = await open(), start = Date.now(); await page.locator('#file').setInputFiles(csv('url,username,password\n' + Array.from({ length: 5000 }, (_, i) => `https://s${i}.com,me@gmail.com,x`).join('\n')));
    await page.locator('#msg').filter({ hasText: '5000 logins read' }).waitFor(); await pull(page); assert.equal(await gone(page), '5000 of 5000 gone'); assert.ok(Date.now() - start < 20000, 'too slow'); assert.deepEqual(page.problems, []);
  });

  await t.test('works offline once open', async () => { const page = await open(); await page.context().setOffline(true); await page.locator('#file').setInputFiles(csv(VAULT)); await pull(page); assert.equal(await gone(page), '5 of 6 gone'); });

  await t.test('an attacker with a foothold still cannot run a script or send data', async () => {
    const page = await open(); leaks = [];
    await page.evaluate(u => { // every way out that a content policy is meant to close
      const quiet = f => { try { const p = f(); p?.catch?.(() => {}); } catch {} }, add = (tag, props) => { const e = Object.assign(document.createElement(tag), props); document.body.append(e); return e; };
      quiet(() => fetch(u + 'fetch')); quiet(() => { const x = new XMLHttpRequest(); x.open('GET', u + 'xhr'); x.send(); }); quiet(() => navigator.sendBeacon(u + 'beacon', 'x')); quiet(() => new WebSocket(u.replace('http', 'ws') + 'ws')); quiet(() => new EventSource(u + 'sse'));
      quiet(() => { new Image().src = u + 'img'; }); quiet(() => add('link', { rel: 'stylesheet', href: u + 'css' })); quiet(() => add('link', { rel: 'prefetch', href: u + 'prefetch' })); quiet(() => add('iframe', { src: u + 'frame' })); quiet(() => add('video', { src: u + 'video' })); quiet(() => add('form', { action: u + 'form' }).submit()); quiet(() => new Worker(u + 'worker'));
      quiet(() => { const s = document.createElement('script'); s.setAttribute('src', u + 'script'); document.body.append(s); }); quiet(() => { const s = document.createElement('style'); s.textContent = `@import "${u}import"; body{background:url(${u}bg)}`; document.head.append(s); });
      quiet(() => { const s = document.createElement('script'); s.append('window.ran=1'); document.body.append(s); }); quiet(() => add('div').setAttribute('onclick', 'window.ran=1')); quiet(() => document.body.lastElementChild.click()); quiet(() => { add('div').innerHTML = '<img src=x onerror="window.ran=1">'; });
    }, url);
    await page.waitForTimeout(1200); assert.deepEqual(leaks, [], 'reached the server'); assert.equal(await page.evaluate(() => window.ran), undefined, 'injected script ran'); assert.equal(page.url(), url);
  });
});
