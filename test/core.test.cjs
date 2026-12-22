const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const core = html.match(/\/\/ ---- core[\s\S]*?\/\/ ---- end core ----/)[0];
const k = new Function(core + '\nreturn { parseCSV, readVault, readSSO, siteFromUrl, boardOf, boards, guessRegistrar, fall, loops, plan, UNKNOWN, dareLink, readDare };')();
const names = r => [...r.fallen.values()].map(f => f.account.name).sort();

test('CSV: quotes, escaped quotes, newlines in notes, BOM, CRLF, semicolons', () => {
  assert.deepEqual(k.parseCSV('\uFEFFa,b\r\n"x, ""y""","line1\nline2"\r\n'), [['a', 'b'], ['x, "y"', 'line1\nline2']]);
  assert.deepEqual(k.parseCSV('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('every supported export yields the same account, and never the password', () => {
  const S = 'hunter2-SECRET';
  const exports = {
    chrome: `name,url,username,password,note\nx,https://open.spotify.com/login,Me@Gmail.com,${S},${S}`,
    firefox: `"url","username","password","httpRealm","formActionOrigin","guid"\n"https://open.spotify.com","me@gmail.com","${S}","","","{1}"`,
    bitwarden: `folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Spotify,${S},,0,https://spotify.com,me@gmail.com,${S},${S}`,
    onepassword: `Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nSpotify,https://spotify.com,me@gmail.com,${S},${S},false,false,,${S}`,
    apple: `Title,URL,Username,Password,Notes,OTPAuth\nSpotify,https://www.spotify.com/,me@gmail.com,${S},${S},`,
    lastpass: `url,username,password,totp,extra,name,grouping,fav\nhttps://spotify.com,me@gmail.com,${S},,${S},Spotify,,0`,
    proton: `type,name,url,email,username,password,note,totp\nlogin,Spotify,https://spotify.com,me@gmail.com,,${S},${S},`,
    keepassxc: `"Group","Title","Username","Password","URL","Notes"\n"Root","Spotify","me@gmail.com","${S}","https://spotify.com","${S}"`,
  };
  for (const [app, csv] of Object.entries(exports)) {
    const v = k.readVault(csv);
    assert.equal(v.accounts.length, 1, app);
    assert.equal(v.accounts[0].site, 'spotify.com', app);
    assert.equal(v.accounts[0].email, 'me@gmail.com', app);
    assert.ok(!JSON.stringify(v).includes(S), app + ' leaked a secret');
  }
  // Chrome, Edge and Brave write the same columns. Only the file name tells them apart.
  for (const [file, holder] of [['Chrome Passwords.csv', 'Google'], ['Google Passwords (1).csv', 'Google'], ['Microsoft Edge Passwords.csv', 'Microsoft'], ['Brave Passwords.csv', ''], ['export.csv', '']])
    assert.equal(k.readVault(exports.chrome, file).vault, holder, file);
  assert.equal(k.readVault(exports.apple).vault, 'Apple');
  assert.equal(k.readVault(exports.bitwarden).vault, '');
});

test('a file without the right columns is refused with a reason', () => {
  assert.throws(() => k.readVault('{"encrypted":true}'), /Export as CSV/);
  assert.throws(() => k.readVault(''), /Export as CSV/);
});

test('sites: subdomains, two-part suffixes, Android apps, IPs, junk', () => {
  assert.equal(k.siteFromUrl('https://login.hdfcbank.co.in/x'), 'hdfcbank.co.in');
  assert.equal(k.siteFromUrl('android://aGFzaA==@com.spotify.music/'), 'spotify.com');
  assert.equal(k.siteFromUrl('github.com'), 'github.com');
  assert.equal(k.siteFromUrl('http://192.168.1.1/admin'), '192.168.1.1');
  assert.equal(k.siteFromUrl('http://'), '');
});

test('duplicate rows collapse, two logins on one site do not', () => {
  const v = k.readVault('url,username,password\nhttps://a.com,x@gmail.com,1\nhttps://www.a.com/login,X@gmail.com,2\nhttps://a.com,y@gmail.com,3');
  assert.equal(v.accounts.length, 2);
});

const vault = k.readVault(`url,username,password
https://accounts.google.com,me@gmail.com,1
https://namecheap.com,me@gmail.com,1
https://paypal.com,me@gmail.com,1
https://blog.example,me@gmail.com,1
https://github.com,me@my.dev,1
https://stripe.com,me@my.dev,1
https://xbox.com,me@outlook.com,1
https://news.ycombinator.com,me,1`).accounts;

test('breaking Google takes the registrar, which takes the domain and its keys', () => {
  const registrar = k.guessRegistrar(vault);
  assert.deepEqual(Object.keys(registrar), ['my.dev']);
  const r = k.fall({ accounts: vault, registrar }, 'Google');
  assert.deepEqual(names(r), ['blog', 'github', 'google', 'namecheap', 'paypal', 'stripe']);
  assert.deepEqual([...r.down], ['Google', 'my.dev']);
  assert.deepEqual(names(k.fall({ accounts: vault, registrar }, 'Microsoft')), ['xbox']);
});

test('lost now vs lost at the next reset', () => {
  const accounts = [...vault, ...k.readSSO('Figma\n\nFigma\n', 'Google')];
  const now = s => [...k.fall(s, 'Google').fallen.values()].filter(f => f.now).map(f => f.account.name).sort();
  assert.deepEqual(now({ accounts }), ['Figma', 'google']);
  assert.equal(now({ accounts, vault: 'Google' }).length, 5); // passwords gone too
});

test('the plan puts the registrar first and its savings are real', () => {
  const state = { accounts: vault, registrar: k.guessRegistrar(vault) };
  const [first, second] = k.plan(state, 'Google');
  assert.equal(first.account.name, 'namecheap');
  assert.equal(first.saves, 3);
  assert.equal(second.account.name, 'paypal');
  const after = k.fall({ ...state, moved: new Set([first.account.id]) }, 'Google');
  assert.equal(after.fallen.size, 6 - first.saves);
});

test('a registrar that resets through its own domain is a loop, and fall() still ends', () => {
  const accounts = k.readVault('url,username,password\nhttps://porkbun.com,me@my.dev,1\nhttps://a.com,me@my.dev,1').accounts;
  const state = { accounts, registrar: k.guessRegistrar(accounts) };
  assert.equal(k.loops(state)[0].domain, 'my.dev');
  assert.equal(k.fall(state, 'my.dev').fallen.size, 2);
});

test('the policy allows only the scripts in the file, and no network', () => {
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /https?:/);
  assert.doesNotMatch(csp, /unsafe|\*|@@/);
  assert.doesNotMatch(html, /<[^>]+\son\w+=|<[^>]+\sstyle=/); // these would need unsafe-inline
  assert.doesNotMatch(html, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|RTCPeerConnection|localStorage|indexedDB|innerHTML)\b/);
  assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="(https?:)?\/\//);
});

test('every settings link is https and on the service it names', () => {
  const list = html.match(/const SERVICES = `([^`]+)`/)[1].split('\n').map(l => l.split(' '));
  const elsewhere = { 'openai.com': 'chatgpt.com' };
  assert.equal(new Set(list.map(s => s[1])).size, list.length);
  for (const [name, site, url] of list) if (url) {
    assert.equal(new URL(url).protocol, 'https:', name);
    assert.equal(k.siteFromUrl(url), elsewhere[site] || site, name);
  }
});

test('falling keys: they land, stay in the room and come to rest', async () => {
  const { createWorld } = await import('../src/physics.js');
  const { Vector3, Quaternion } = await import('three');
  const w = createWorld({ floor: -8, wall: 0, front: 11, gravity: -34 }), bodies = [];
  const spots = [[1, 0, 0, .06], [0, 1, 0, .06], [0, 0, 1, .05], [.5, .5, 0, .08]];
  for (let i = 0; i < 60; i++) { const x = (i % 6) * .3, y = Math.floor(i / 6) * .4; bodies.push(w.add([new Vector3(x - .27, y, 1), new Vector3(x + .27, y, 1), new Vector3(x, y - 1.26, 1)], new Vector3(i % 3 - 1, 0, i % 4), new Vector3(i % 5, 2, i % 7 - 3), spots, i)); }
  let steps = 0; while (!w.asleep() && steps < 1200) { w.step(steps % 2 ? 1 / 60 : 1 / 25); steps++; }
  assert.ok(steps < 1200, 'still moving after 1200 steps');
  for (const b of bodies) {
    const p = new Vector3(), q = new Quaternion(); w.pose(b, 0, p, q);
    assert.ok(p.toArray().every(Number.isFinite)); assert.ok(p.y > -8.01 && p.y < -5, `y ${p.y}`); assert.ok(p.z > -.05 && p.z < 11.1, `z ${p.z}`); assert.ok(Math.abs(q.length() - 1) < 1e-6);
  }
});

test('labels: a brand inside another word does not count', () => {
  const why = site => k.plan({ accounts: k.readVault(`url,username,password\nhttps://${site},me@gmail.com,x`).accounts }, 'Google')[0].why;
  for (const site of ['purchase.com', 'otherwise.com', 'cities.com', 'stairs.com', 'android.me']) assert.equal(why(site), '', site);
  for (const site of ['chase.com', 'wise.com', 'paypal.com', 'cash.app', 'hsbc.co.uk', 'icicibank.com', 'bankofamerica.com']) assert.equal(why(site), 'Your money is in it.', site);
  for (const site of ['irs.gov', 'nhs.uk', 'id.me', 'incometax.gov.in']) assert.equal(why(site), 'It holds government or health records.', site);
});

test('a phone number is a hook of its own', () => {
  const { accounts } = k.readVault('url,username,password\nhttps://flipkart.com,98765 43210,x\nhttps://swiggy.com,+91 98765-43210,x\nandroid://h@com.whatsapp/,,x\nhttps://paytm.com,me@gmail.com,x\nhttps://hdfcbank.com,12345678,x\nhttps://chess.com,mayaok,x');
  const state = { accounts, vault: '', registrar: {}, moved: new Set() }, on = Object.fromEntries([...k.boards(state)].map(([b, list]) => [b, list.map(a => a.name)]));
  assert.deepEqual(on, { 'your carrier': ['flipkart', 'swiggy', 'whatsapp'], Google: ['paytm'], 'No email on file': ['hdfcbank', 'chess'] });
  const { fallen } = k.fall(state, 'your carrier'); assert.equal(fallen.size, 3); assert.ok([...fallen.values()].every(f => !f.now), 'a lost number only bites at the next code');
  assert.deepEqual(k.readDare(new URL(k.dareLink(3, 6, 'your carrier')).hash), { n: 3, total: 6, root: 'carrier' });
});

test('a dare link carries counts and a provider, and nothing else gets in', () => {
  const read = link => k.readDare(new URL(link).hash);
  assert.deepEqual(read(k.dareLink(39, 50, 'Google')), { n: 39, total: 50, root: 'Google' });
  assert.deepEqual(read(k.dareLink(3, 4, 'Mail.ru')), { n: 3, total: 4, root: 'Mail.ru' });
  const own = k.dareLink(5, 9, 'maya.studio'); assert.ok(!own.includes('maya')); assert.deepEqual(read(own), { n: 5, total: 9, root: 'domain' });
  for (const bad of ['', '#fix', '#51-50-Google', '#0-0-Google', '#1-2-Evil', '#1-2-maya.studio', '#-1-2-Google', '#1-2-Google<b>', '#1-2-Google\n', '#123456-999999-Google']) assert.equal(k.readDare(bad), null, bad);
});
