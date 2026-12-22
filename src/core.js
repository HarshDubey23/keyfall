// ---- core: no DOM in this block, so `node --test` can run it as is ----

// [name, mailbox domains, sites that ARE the provider account]
const PROVIDERS = [
  ['Google', /^(gmail|googlemail)\.com$/, /^(google|youtube|blogger|gmail)\.[a-z.]+$/],
  ['Microsoft', /^(outlook|hotmail|live|msn|passport)\.[a-z.]+$/, /^(live|microsoft|microsoftonline|office|outlook|xbox|hotmail)\.com$/],
  ['Apple', /^(icloud|me|mac)\.com$/, /^(apple|icloud)\.com$/],
  ['Yahoo', /^(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com|aol\.com)$/, /^(yahoo|aol)\.com$/],
  ['Proton', /^(proton\.me|protonmail\.com|pm\.me)$/, /^(proton\.me|protonmail\.com)$/],
  ['Zoho', /^(zoho(mail)?)\.[a-z.]+$/, /^zoho\.[a-z.]+$/],
  ['Fastmail', /^fastmail\.[a-z.]+$/, /^fastmail\.com$/],
  ['Tuta', /^(tuta\.(com|io)|tutanota\.(com|de)|tutamail\.com|keemail\.me)$/, /^(tuta\.com|tutanota\.com)$/],
  ['GMX', /^(gmx\.[a-z.]+|web\.de|mail\.com)$/, /^(gmx\.[a-z.]+|web\.de)$/],
  ['Yandex', /^(yandex\.[a-z.]+|ya\.ru)$/, /^yandex\.[a-z.]+$/],
  ['Mail.ru', /^(mail|bk|inbox|list)\.ru$/, /^mail\.ru$/],
  ['QQ', /^(qq|foxmail)\.com$/, /^qq\.com$/],
  ['NetEase', /^(163|126)\.com$|^yeah\.net$/, /^163\.com$/],
  ['Rediffmail', /^rediffmail\.com$/, /^rediff\.com$/],
  ['Naver', /^naver\.com$/, /^naver\.com$/],
];
const REGISTRARS = /^(namecheap|godaddy|porkbun|cloudflare|gandi|hover|name|dynadot|namesilo|squarespace|wix|ionos|ovh|ovhcloud|hostinger|bluehost|spaceship|enom|networksolutions|register|bigrock|inwx|infomaniak|domain|domains|key-systems|tucows|epik|netim|namebright|regery)\.[a-z.]+$/;
const UNKNOWN = 'No email on file';
const MOVED = 'Moved';
const CARRIER = 'your carrier'; // holds every key that opens with a code sent to your phone number
const PHONE_APPS = /^(whatsapp\.com|telegram\.org|signal\.org|phonepe\.com|paytm\.com)$/;
// shortcut: any ten-digit username counts as a phone number, so a ten-digit customer number lands on the wrong hook; ask the person if that turns out common
const isPhone = user => /^(\+\d{8,15}|\d{10})$/.test(user.replace(/[\s().-]/g, ''));

// What to rescue first. Order is the priority.
const KINDS = [
  ['It unlocks your other passwords.', /^(1password|bitwarden|lastpass|dashlane|nordpass|keepersecurity|enpass|roboform)\./],
  ['It holds your domain.', REGISTRARS],
  ['Your money is in it.', /bank|^cash\.app$|^(paypal|stripe|wise|revolut|venmo|razorpay|paytm|phonepe|zerodha|groww|coinbase|binance|kraken|schwab|fidelity|vanguard|chase|hsbc|barclays|monzo|amex|americanexpress|citi|wellsfargo|capitalone|intuit|klarna)\./],
  ['It holds government or health records.', /\.gov(\.|$)|\.gob\.|\.gouv\.|\.nic\.in$|^nhs\.|^id\.me$|health/],
  ['It controls your phone number.', /^(airtel|jio|myvi|verizon|att|t-mobile|vodafone|o2|ee|orange|telekom)\./],
  ['Your work is in it.', /^(github|gitlab|bitbucket|amazonaws|aws|vercel|netlify|digitalocean|slack|notion|figma|linkedin|npmjs|pypi|docker|heroku|atlassian)\./],
];

// shortcut: a short list of two-part suffixes instead of the 10k-line Public Suffix List; swap in the PSL if odd domains group wrongly
const siteOf = host => {
  const p = host.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (p.length < 3 || /^\d+$/.test(p.at(-1))) return p.join('.');
  const two = p.at(-1).length === 2 && /^(co|com|gov|ac|org|net|edu|nic|gob|gouv|or|ne|go)$/.test(p.at(-2));
  return p.slice(two ? -3 : -2).join('.');
};

function siteFromUrl(raw) {
  const url = (raw || '').trim().split(/[\n,]\s*(?=\w+:\/\/)/)[0];
  if (!url) return '';
  const app = url.match(/^android(?:app)?:\/\/(?:[^@/]*@)?([\w.]+)/i); // Chrome saves app logins as android://hash@com.spotify.music/
  if (app) { const p = app[1].toLowerCase().split('.'); return p.length > 1 ? p[1] + '.' + p[0] : p[0]; }
  try { return siteOf(new URL(/^[a-z][\w+.-]*:\/\//i.test(url) ? url : 'https://' + url).hostname); } catch { return ''; }
}

function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.slice(0, (text + '\n').indexOf('\n'));
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(Boolean));
}

const EMAIL = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/;
const mailProvider = domain => PROVIDERS.find(p => p[1].test(domain))?.[0];
const label = (site, title) => (site ? site.split('.')[0] : title || '?').trim();

// Reads any password manager's CSV by its column names. Only site, title and username leave this function.
function readVault(text, file = '') {
  const [head = [], ...rows] = parseCSV(text);
  const names = head.map(h => h.trim().toLowerCase());
  const col = (...want) => names.findIndex(n => want.includes(n));
  const url = col('url', 'login_uri', 'website', 'uri', 'web site', 'login url', 'urls'), title = col('title', 'name', 'account');
  const user = col('username', 'login_username', 'user name', 'login', 'login name', 'user'), mail = col('email', 'e-mail');
  if (url < 0 || (user < 0 && mail < 0)) throw new Error('No website and username columns found. Export as CSV (not JSON or an encrypted file) and try again.');
  const seen = new Map();
  for (const r of rows) {
    const site = siteFromUrl(r[url]), name = label(site, r[title]);
    const ids = [r[mail], r[user]].map(v => (v || '').trim());
    const email = ids.find(v => EMAIL.test(v))?.toLowerCase() || '';
    if (!site && !email) continue; // secure notes, cards, Wi-Fi passwords
    const login = email || ids.find(Boolean) || '', key = (site || name.toLowerCase()) + '|' + login.toLowerCase(), phone = !email && (PHONE_APPS.test(site) || isPhone(login));
    if (!seen.has(key)) seen.set(key, { id: key, name, site, email, user: login, ...(phone && { phone }) });
  }
  const header = names.join();
  // Chrome, Edge and Brave write the same columns, so only the file name says whose account holds the passwords.
  const chromium = /edge/i.test(file) ? 'Microsoft' : /chrome|google/i.test(file) ? 'Google' : '';
  const vault = /^name,url,username,password(,note)?$/.test(header) ? chromium : /^title,url,username,password,notes,otpauth$/.test(header) ? 'Apple' : '';
  return { accounts: [...seen.values()], vault };
}

// One service per line, for "Sign in with Google" accounts that no password manager knows about.
const readSSO = (text, via) => [...new Set(text.split('\n').map(l => l.trim()).filter(l => l && l.length <= 40))]
  .map(name => ({ id: `sso|${via}|${name.toLowerCase()}`, name, site: '', email: '', user: '', via }));

// Which board does this key hang on? The one that can take it away.
function boardOf(a, moved) {
  if (moved?.has(a.id)) return MOVED;
  if (a.via) return a.via;
  if (a.phone) return CARRIER;
  const own = a.site && PROVIDERS.find(p => p[2].test(a.site));
  if (own) return own[0];
  const domain = a.email.match(EMAIL)?.[1];
  return domain ? mailProvider(domain) || domain : UNKNOWN;
}

// state: { accounts, vault, registrar: { 'my.dev': accountId }, moved: Set }
function boards(state) {
  const map = new Map();
  for (const a of state.accounts) {
    const b = boardOf(a, state.moved);
    map.has(b) ? map.get(b).push(a) : map.set(b, [a]);
  }
  return map;
}
const isOwnDomain = b => b.includes('.') && b !== 'Mail.ru';

// With one custom domain and one registrar login, the link is safe to guess. Otherwise the person picks.
function guessRegistrar(accounts) {
  const own = [...boards({ accounts }).keys()].filter(isOwnDomain);
  const regs = accounts.filter(a => REGISTRARS.test(a.site));
  return own.length === 1 && regs.length === 1 ? { [own[0]]: regs[0].id } : {};
}

// Break one board, then keep going: a fallen registrar login takes its domain down, and every key on that domain.
function fall(state, root) {
  const map = boards(state), down = new Set([root]), fallen = new Map();
  for (const b of down) { // a Set visits members added while looping
    for (const a of map.get(b) || []) {
      const now = !!a.via || state.vault === root || PROVIDERS.some(p => p[0] === b && p[2].test(a.site));
      fallen.set(a.id, { account: a, board: b, now });
      for (const [domain, id] of Object.entries(state.registrar || {})) if (id === a.id && map.has(domain)) down.add(domain);
    }
  }
  return { fallen, down };
}

// A domain whose registrar login resets through that same domain has no way back in.
const loops = state => Object.entries(state.registrar || {}).filter(([domain, id]) => {
  const a = state.accounts.find(x => x.id === id);
  return a && boardOf(a, state.moved) === domain;
}).map(([domain, id]) => ({ domain, account: state.accounts.find(x => x.id === id) }));

const kindOf = a => KINDS.findIndex(k => k[1].test(a.site || a.name.toLowerCase() + '.'));

// Which few keys should move first? Most keys saved wins; ties go to money, work and so on.
function plan(state, root, max = 7) {
  const { fallen } = fall(state, root);
  const holders = new Set(Object.values(state.registrar || {}));
  return [...fallen.values()].filter(f => f.account.via || !PROVIDERS.some(p => p[2].test(f.account.site))).map(({ account }) => {
    const saves = holders.has(account.id) ? fallen.size - fall({ ...state, moved: new Set([...(state.moved || []), account.id]) }, root).fallen.size : 1;
    const k = kindOf(account);
    return { account, saves, why: k < 0 ? '' : KINDS[k][0], rank: k < 0 ? KINDS.length : k };
  }).sort((a, b) => b.saves - a.saves || a.rank - b.rank || a.account.name.localeCompare(b.account.name)).slice(0, max);
}

// A dare link holds two counts and who did it, never an account. "domain" stands in for a domain of your own.
const dareLink = (n, total, root) => `https://harshdubey23.github.io/keyfall/#${n}-${total}-${isOwnDomain(root) ? 'domain' : root === CARRIER ? 'carrier' : root}`;
function readDare(hash) {
  const [, n, total, root] = hash.match(/^#(\d{1,5})-(\d{1,5})-([A-Za-z.]+)$/) || [];
  return +total > 0 && +n <= +total && (root === 'domain' || root === 'carrier' || PROVIDERS.some(p => p[0] === root)) ? { n: +n, total: +total, root } : null;
}
// ---- end core ----
