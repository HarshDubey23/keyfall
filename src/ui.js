// ---- the page: reads your file or your taps, asks the core what falls, tells the scene to drop it ----
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// name, site, and the page where you change its email. A link is listed only if it answered when last checked.
const SERVICES = `WhatsApp whatsapp.com
Netflix netflix.com https://www.netflix.com/account
Spotify spotify.com https://www.spotify.com/account/profile/
Amazon amazon.com https://www.amazon.com/gp/css/homepage.html
PayPal paypal.com
Instagram instagram.com https://accountscenter.instagram.com/personal_info/contact_points/
Facebook facebook.com
X x.com https://x.com/settings/email
Reddit reddit.com https://www.reddit.com/settings/account
Discord discord.com https://discord.com/channels/@me
LinkedIn linkedin.com https://www.linkedin.com/mypreferences/d/manage-email-addresses
GitHub github.com https://github.com/settings/emails
Telegram telegram.org
Signal signal.org
Steam steampowered.com https://store.steampowered.com/account/
PlayStation playstation.com https://www.playstation.com/acct/management
Epic epicgames.com
Twitch twitch.tv https://www.twitch.tv/settings/security
TikTok tiktok.com
Pinterest pinterest.com
Uber uber.com
Airbnb airbnb.com https://www.airbnb.com/account-settings/personal-info
Booking booking.com https://account.booking.com/mysettings/personal
Wise wise.com https://wise.com/settings/
Revolut revolut.com https://app.revolut.com/settings
Stripe stripe.com https://dashboard.stripe.com/settings/user
Coinbase coinbase.com https://accounts.coinbase.com/profile
Chase chase.com
PhonePe phonepe.com
Paytm paytm.com
Dropbox dropbox.com https://www.dropbox.com/account/general
Notion notion.so https://www.notion.so/my-account
Figma figma.com https://www.figma.com/settings
Canva canva.com
Slack slack.com https://slack.com/account/settings
Zoom zoom.us https://zoom.us/profile
Adobe adobe.com https://account.adobe.com/profile
ChatGPT openai.com https://chatgpt.com/#settings/Account
Duolingo duolingo.com https://www.duolingo.com/settings/account
Strava strava.com https://www.strava.com/settings/profile
Medium medium.com https://medium.com/me/settings
Patreon patreon.com https://www.patreon.com/settings/basics
Substack substack.com https://substack.com/settings
eBay ebay.com
Etsy etsy.com https://www.etsy.com/your/account
NYTimes nytimes.com https://www.nytimes.com/account/settings
Trello trello.com https://trello.com/your/account
Vercel vercel.com https://vercel.com/account
Cloudflare cloudflare.com https://dash.cloudflare.com/profile
Namecheap namecheap.com
GoDaddy godaddy.com https://account.godaddy.com/profile
Porkbun porkbun.com https://porkbun.com/account
1Password 1password.com https://my.1password.com/profile
Bitwarden bitwarden.com https://vault.bitwarden.com/#/settings/account`.split('\n').map(l => { const [name, site, url] = l.split(' '); return { name, site, url }; });
const EXTRA = { 'google.com': 'Google', 'youtube.com': 'YouTube', 'apple.com': 'Apple', 'xbox.com': 'Xbox', 'ikea.com': 'IKEA', 'mailchimp.com': 'Mailchimp', 'tripadvisor.com': 'Tripadvisor' };
const known = a => SERVICES.find(s => s.site === a.site || (!a.site && s.name.toLowerCase() === a.name.toLowerCase()));
const nameOf = a => known(a)?.name || EXTRA[a.site] || a.name.charAt(0).toUpperCase() + a.name.slice(1);

// A made-up person. Goes through the same importer as a real export.
const DEMO = 'name,url,username,password,note\n' + [
  ['maya.okafor@gmail.com', 'accounts.google.com youtube.com namecheap.com paypal.com amazon.com netflix.com airbnb.com uber.com wise.com chase.com linkedin.com dropbox.com ebay.com etsy.com steampowered.com discord.com reddit.com adobe.com booking.com strava.com nytimes.com patreon.com verizon.com ikea.com'],
  ['hello@maya.studio', 'github.com stripe.com figma.com notion.so vercel.com slack.com mailchimp.com'],
  ['maya.okafor@outlook.com', 'xbox.com minecraft.net spotify.com epicgames.com'],
  ['maya@icloud.com', 'apple.com tripadvisor.com'],
  ['mayaok', 'letterboxd.com wikipedia.org chess.com lichess.org archive.org'],
].flatMap(([u, s]) => s.split(' ').map(h => `x,https://${h}/,${u},not-a-password,`)).join('\n');
const DEMO_SSO = 'Canva\nDuolingo\nMedium\nTrello\nZoom\nMiro\nQuora\nPinterest';

const dare = readDare(location.hash), touch = matchMedia('(pointer: coarse)');
let scene, state, mode = 'demo', broken = null, root = 'Google', fileAccounts = [], tapped = [];
const total = () => state.accounts.length;
const count = b => fall(state, b).fallen.size;
const hookable = () => [...boards(state).keys()].filter(b => b !== UNKNOWN && b !== MOVED);

// ---- sound: off until asked for ----
let audio, lastClink = 0;
const sound = {
  clink(speed) {
    if (audio?.state !== 'running' || audio.currentTime - lastClink < .024) return;
    const t = lastClink = audio.currentTime, base = 2100 + Math.random() * 2600;
    for (const [mult, vol] of [[1, .05], [1.51, .03], [2.76, .018]]) {
      const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = base * mult;
      g.gain.setValueAtTime(vol * Math.min(1, speed / 14), t); g.gain.exponentialRampToValueAtTime(.0001, t + .09 + Math.random() * .14);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .26);
    }
  },
  crack() {
    if (audio?.state !== 'running') return;
    const t = audio.currentTime, n = audio.sampleRate * .5, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 7);
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = .55; s.connect(f).connect(g).connect(audio.destination); s.start(t);
  },
};

// ---- the wall ----
const tagFor = a => ({ id: state.accounts.indexOf(a), name: nameOf(a) }); // all the 3D code ever learns about an account
function hang(intro) {
  const map = boards(state), main = map.has(root) || !map.size ? root : hookable()[0], holder = d => state.accounts.find(a => a.id === state.registrar[d]);
  const kid = d => { const h = holder(d); return h && boardOf(h, state.moved) !== d ? boardOf(h, state.moved) : ''; };
  const rest = [...map.keys()].filter(b => b !== main).sort((a, b) => (kid(b) === main) - (kid(a) === main) || map.get(b).length - map.get(a).length);
  scene.setGroups([main, ...rest].filter(Boolean).map(name => ({ name, heldBy: kid(name) === main && name !== main ? main : '', keys: (map.get(name) || []).map(tagFor) })), still.matches ? 0 : intro);
}

function fillSelect(select, names, value) {
  select.replaceChildren(...names.map(n => new Option(n, n))); select.value = value;
  const m = $('measure'); m.style.font = getComputedStyle(select).font; m.textContent = select.value; select.style.width = `calc(${m.offsetWidth}px + .66em)`;
}

function idle() {
  const list = hookable().sort((a, b) => count(b) - count(a)); if (!list.includes(root)) root = list[0] || 'Google';
  document.body.dataset.view = 'idle'; fillSelect($('root'), list, root); const n = count(root);
  $('lead').textContent = mode === 'demo' && dare ? `Whoever sent you this loses ${dare.n} of ${dare.total} accounts to ${{ domain: 'their own domain', carrier: 'their carrier' }[dare.root] || dare.root}. Watch Maya’s fall, then hang yours.` : mode === 'demo' ? `Maya is made up. Of her ${total()} accounts, ${root} can reset ${n}.` : `Of your ${plural(total(), 'account')}, ${root} can reset ${n}.`;
  $('pull').firstElementChild.textContent = `Hold to pull ${root} out`; $('fix').hidden = true;
}

function lockOut() {
  const { fallen, down } = fall(state, root), list = [...fallen.values()], now = list.filter(f => f.now).length; broken = root;
  scene.snap([...down]); if (still.matches) scene.settle();
  document.body.dataset.view = 'down';
  $('gone').textContent = `${list.length} of ${total()} gone`;
  const chain = [...down].filter(d => d !== root), a = chain[0] && state.accounts.find(x => x.id === state.registrar[chain[0]]);
  $('how').textContent = (now ? `${now} at once, ${list.length - now} the next time a site wants a reset or a login code.` : 'Each one goes the next time its site wants a reset or a login code.') + (a ? ` ${chain[0]} fell too, because ${nameOf(a)} holds that domain and resets through ${boardOf(a, state.moved)}.` : '') + versus(list.length / total());
  $('try').hidden = mode !== 'demo'; $('first').className = mode === 'demo' ? 'plain' : 'tag'; report(fallen); offer(list.length);
}

const versus = mine => { if (!dare || mode === 'demo') return ''; const gap = mine - dare.n / dare.total; return ` That’s ${Math.abs(gap) < .005 ? 'the same share as' : gap > 0 ? 'worse than' : 'better than'} whoever sent you here, who loses ${dare.n} of ${dare.total}.`; };

function hangBack() { broken = null; if (state.moved.size) hang(.012); else scene.restore(); idle(); if (still.matches) scene.settle(); }

// ---- hold to pull ----
let held = 0, holding = false, auto = false, prev = 0;
function pulling(now) {
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; held += holding || auto ? dt / 1.15 : -dt * 3.2; held = Math.max(0, held);
  scene.pull(Math.min(1, held)); $('pull').style.setProperty('--held', Math.min(1, held));
  if (held >= 1) { held = 0; holding = auto = false; $('pull').style.setProperty('--held', 0); scene.pull(0); lockOut(); $('gone').focus({ preventScroll: true }); return; }
  if (held > 0 || holding || auto) requestAnimationFrame(pulling);
}
const press = key => { if (!total() || !scene) return; if (still.matches) { lockOut(); $('gone').focus({ preventScroll: true }); return; } const busy = held > 0; key ? auto = true : holding = true; if (!busy) { prev = performance.now(); requestAnimationFrame(pulling); } };
$('pull').addEventListener('pointerdown', e => { if (e.button === 0) { $('pull').setPointerCapture(e.pointerId); press(false); } });
for (const type of ['pointerup', 'pointercancel']) $('pull').addEventListener(type, () => { if (holding) { holding = false; $('pull').firstElementChild.textContent = 'Keep holding'; } });
$('pull').addEventListener('click', e => { if (e.detail === 0) press(true); }); // keyboard and screen readers
$('pull').addEventListener('contextmenu', e => e.preventDefault());

// ---- what to do about it ----
function report(fallen) {
  $('fix').hidden = false; const base = fall({ ...state, moved: new Set() }, broken).fallen.size, list = [...fallen.values()];
  const done = state.accounts.filter(a => state.moved.has(a.id)), todo = plan(state, broken, Math.max(1, 7 - done.length));
  const row = (a, saves, why, checked) => {
    const li = el('li'), lab = el('label'), box = el('input'), text = el('span', null, 'what'), url = known(a)?.url; box.type = 'checkbox'; box.checked = checked; box.dataset.id = a.id;
    text.append(el('b', nameOf(a)), el('small', [why, a.via ? `Add a password or passkey, so ${a.via} isn’t the only way in.` : a.phone ? 'Add an email or a passkey if it offers one, so a texted code isn’t the only way in.' : `Change its email to one outside ${broken}.`].filter(Boolean).join(' '))); lab.append(box, text); li.append(lab);
    if (saves > 1) li.append(el('span', `saves ${saves}`, 'saves')); if (url) { const go = el('a', 'Open its settings'); go.href = url; go.target = '_blank'; go.rel = 'noreferrer'; li.append(go); } return li;
  };
  $('plan').replaceChildren(...done.map(a => row(a, 0, '', true)), ...todo.map(s => row(s.account, s.saves, s.why, false)));
  $('after').textContent = done.length ? `${base} would have fallen. Now ${list.length} would.` : `Tick a key once you’ve moved it. ${list.length} fall today.`;
  const box = $('lists'); box.replaceChildren();
  for (const l of loops(state)) box.append(el('p', `Loop: ${nameOf(l.account)} holds ${l.domain}, but its reset emails go to ${l.domain}. If that domain lapses, nobody can let you back in.`, 'loop'));
  const section = (title, note, items) => { if (!items.length) return; const part = el('div'); part.append(el('h3', title), el('p', note), el('p', items.map(f => nameOf(f.account)).sort((a, b) => a.localeCompare(b)).join(', '), 'names')); box.append(part); };
  section('Gone at once', state.vault === broken ? `Your passwords live with ${broken}, so they go with the reset emails.` : `You sign in to these with ${broken} itself.`, list.filter(f => f.now));
  section('Gone at the next reset', 'Your password still works until you forget it, the site logs you out, or it sends you a code.', list.filter(f => !f.now));
}
$('plan').onchange = e => { const { id } = e.target.dataset; e.target.checked ? state.moved.add(id) : state.moved.delete(id); const f = fall(state, broken); report(f.fallen); $('gone').textContent = `${f.fallen.size} of ${total()} gone`; offer(f.fallen.size); document.querySelector(`#plan input[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); };

// ---- no file: tap what you use ----
const OWN = 'my own domain', NUMBER = 'my phone number';
const mailbox = () => $('box').value === OWN ? $('domain').value.trim().toLowerCase().replace(/^.*@/, '') : $('box').value === NUMBER ? CARRIER : $('box').value;
function openPicker() {
  mode = 'tap'; broken = null; fileAccounts = []; document.body.dataset.view = 'pick'; fillSelect($('box'), ['Google', 'Microsoft', 'Apple', 'Yahoo', 'Proton', NUMBER, OWN], 'Google'); $('domain').hidden = true; refreshTaps();
  $('names').firstElementChild.focus({ preventScroll: true });
}
const MAIL = { Google: 'gmail.com', Microsoft: 'outlook.com', Apple: 'icloud.com', Yahoo: 'yahoo.com', Proton: 'proton.me' };
function tap(s) {
  const at = tapped.findIndex(a => a.site === s.site); if (at >= 0) { tapped.splice(at, 1); refreshTaps(); return; }
  const box = mailbox(), phone = box === CARRIER || PHONE_APPS.test(s.site), domain = MAIL[box] || box; if (!phone && !EMAIL.test('me@' + domain)) { $('domain').focus(); return; }
  const via = !phone && $('via').checked && /^(Google|Microsoft|Apple)$/.test(box) ? box : undefined, a = { id: 'tap|' + s.site, name: s.name, site: s.site, email: phone ? '' : 'me@' + domain, user: '', ...(phone && { phone }), ...(via && { via }) };
  tapped.push(a); state.accounts = [...tapped]; state.registrar = guessRegistrar(state.accounts); const where = boardOf(a);
  if (where === root && tapped.length > 1 && !Object.keys(state.registrar).length) scene.addKey(tagFor(a)); else refreshTaps(); showTaps();
}
function refreshTaps() { state = { accounts: [...tapped], vault: '', registrar: guessRegistrar(tapped), moved: new Set() }; const b = mailbox(); root = tapped.some(a => boardOf(a) === b) || !tapped.length ? b : hookable()[0]; hang(0); scene.look('pick'); showTaps(); }
function showTaps() {
  $('names').replaceChildren(...($('names').children.length ? $('names').children : SERVICES.map(s => { const b = el('button', s.name); b.type = 'button'; b.onclick = () => tap(s); b.dataset.site = s.site; return b; })));
  for (const b of $('names').children) b.setAttribute('aria-pressed', tapped.some(a => a.site === b.dataset.site));
  const box = mailbox(); $('viaRow').hidden = !/^(Google|Microsoft|Apple)$/.test(box); $('viaName').textContent = box; $('done').disabled = !tapped.length; $('usual').hidden = !!tapped.length; $('tally').textContent = tapped.length ? `${plural(tapped.length, 'key')} up` : 'Nothing hung yet';
}
$('box').onchange = () => { fillSelect($('box'), [...$('box').options].map(o => o.value), $('box').value); $('domain').hidden = $('box').value !== OWN; if ($('box').value === OWN) $('domain').focus(); else if (tapped.some(a => boardOf(a) === mailbox())) refreshTaps(); showTaps(); };
$('usual').onclick = () => { for (const s of SERVICES.slice(0, 12)) tap(s); if (tapped.length) { $('tally').textContent = `${tapped.length} keys up. Tap any you don’t use`; $('names').firstElementChild.focus({ preventScroll: true }); } };
$('done').onclick = () => { root = hookable().sort((a, b) => count(b) - count(a))[0]; hang(.012); idle(); domainPickers(); $('pull').focus({ preventScroll: true }); };

// ---- your own export ----
function useMine() { const accounts = mode === 'file' ? [...fileAccounts, ...readSSO($('sso').value, 'Google')] : [...tapped]; state = { accounts, vault: mode === 'file' ? $('vault').value : '', registrar: guessRegistrar(accounts), moved: new Set() }; }
function domainPickers() {
  const own = [...boards(state).keys()].filter(isOwnDomain), regs = state.accounts.filter(a => REGISTRARS.test(a.site));
  $('domains').replaceChildren(...(mode === 'demo' || !regs.length ? [] : own.map((d, i) => {
    const box = el('div', null, 'field'), lab = el('label', `Who sold you ${d}?`), sel = el('select'); lab.htmlFor = sel.id = 'dom' + i;
    sel.append(new Option('Not mine, or I don’t know', ''), ...regs.map(a => new Option(`${nameOf(a)} (${a.user || a.email || 'no username'})`, a.id))); sel.value = state.registrar[d] || '';
    sel.onchange = () => { sel.value ? state.registrar[d] = sel.value : delete state.registrar[d]; broken = null; hang(.012); idle(); }; box.append(lab, sel); return box;
  })));
}
const say = (text, bad) => { $('msg').textContent = text; $('msg').classList.toggle('bad', !!bad); };
function showFile() { broken = null; mode = 'file'; useMine(); root = hookable().sort((a, b) => count(b) - count(a))[0] || 'Google'; domainPickers(); hang(.012); idle(); }
async function readFile(file) {
  if (!file) return;
  try {
    if (file.size > 2e7) throw new Error('That file is over 20 MB, so it is probably not a password export. Pick the CSV.');
    const { accounts, vault } = readVault(await file.text(), file.name); if (!accounts.length) throw new Error('That file has the right columns but no logins in it.');
    fileAccounts = accounts; $('vault').value = vault; showFile(); say(`${plural(accounts.length, 'login')} read. Now delete ${file.name}: it holds every password in plain text.`); $('hero').scrollIntoView();
  } catch (e) { say(e.message, true); }
}
$('file').onchange = e => { readFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); readFile(e.dataTransfer.files[0]); });
$('sso').onchange = $('vault').onchange = () => { if (fileAccounts.length || $('sso').value.trim()) showFile(); };

$('root').onchange = () => { root = $('root').value; hang(.012); idle(); };
$('back').onclick = () => { hangBack(); $('pull').focus({ preventScroll: true }); };
$('mine').onclick = $('try').onclick = openPicker;
$('maya').onclick = () => { demo(); hang(.012); idle(); };

// ---- show someone: counts only, and the tags in the shot are blank ----
const TYPE = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) : '';
let clip = null;
const because = () => isOwnDomain(broken) ? `if ${mode === 'demo' ? 'Maya’s' : 'my'} domain lapses` : `if ${broken === CARRIER ? 'my carrier' : broken} locks ${mode === 'demo' ? 'Maya' : 'me'} out`;
const download = (blob, name) => { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
function letter(g, w, size, title) {
  const shade = g.createLinearGradient(0, 0, 0, 260 * size); shade.addColorStop(0, 'rgb(5 9 54 / .75)'); shade.addColorStop(1, 'rgb(5 9 54 / 0)'); g.fillStyle = shade; g.fillRect(0, 0, w, 260 * size);
  g.fillStyle = '#f7efdd'; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.font = `${104 * size}px Rakkas`; g.fillText(title, 56, 138 * size, w - 112); g.font = `600 ${30 * size}px "Schibsted Grotesk"`; g.fillText(because(), 60, 190 * size, w - 120);
  g.font = `600 ${22 * size}px "Schibsted Grotesk"`; g.textAlign = 'right'; g.fillText('github.com/HarshDubey23/keyfall', w - 52, 48 * size);
}
function offer(n) { clip = null; $('clip').textContent = 'Save the clip'; $('clip').hidden = !TYPE || !n; $('dare').textContent = 'Dare a friend'; $('dare').hidden = mode === 'demo' || !n; }
$('dare').onclick = async () => {
  const n = fall(state, broken).fallen.size, text = `${n} of my ${total()} accounts go ${because()}. How many of yours?`, url = dareLink(n, total(), broken);
  if (touch.matches && navigator.share) { navigator.share({ text, url }).catch(() => {}); return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); $('dare').textContent = 'Copied, now paste it to them'; } catch { $('how').textContent = `${text} ${url}`; }
};
$('clip').onclick = async () => {
  if (clip) { navigator.share({ files: [clip] }).catch(() => {}); return; } // a share needs a fresh tap, and filming takes too long to count as one
  const { fallen, down } = fall(state, broken), title = `${fallen.size} of ${total()} gone`; document.body.dataset.view = 'film'; hang(0);
  try {
    const type = TYPE.split(';')[0], file = new File([await scene.record(1080, 1080, TYPE, [...down], (g, fell) => letter(g, 1080, 1.35, fell ? title : 'What falls'))], `keyfall.${type.slice(6)}`, { type });
    if (touch.matches && navigator.canShare?.({ files: [file] })) { clip = file; $('clip').textContent = 'Send the clip'; } else { download(file, file.name); $('clip').textContent = 'Saved. Film it again'; }
  } catch (e) { console.warn('The clip failed.', e); $('clip').textContent = 'The clip didn’t work. Try again'; }
  if (document.body.dataset.view === 'film') { document.body.dataset.view = 'down'; $('clip').focus({ preventScroll: true }); }
};
$('save').onclick = () => { const c = scene.picture(1200, 630), g = c.getContext('2d'); if (!g) return; letter(g, 1200, 1, $('gone').textContent); c.toBlob(b => download(b, 'keyfall.png')); };
$('sound').onclick = async () => { audio ||= new AudioContext(); const on = $('sound').getAttribute('aria-pressed') !== 'true'; await (on ? audio.resume() : audio.suspend()); $('sound').setAttribute('aria-pressed', on); $('sound').lastElementChild.textContent = on ? 'Sound on' : 'Sound off'; };

function demo() { mode = 'demo'; root = 'Google'; broken = null; const { accounts } = readVault(DEMO), all = [...accounts, ...readSSO(DEMO_SSO, 'Google')]; state = { accounts: all, vault: '', registrar: guessRegistrar(all), moved: new Set() }; }

async function start() {
  demo(); idle(); await Promise.all(['20px Rakkas', '600 20px "Schibsted Grotesk"'].map(f => document.fonts.load(f))); await new Promise(r => setTimeout(r, 40)); // let the headline paint before the GPU work
  const tip = $('tip'), hover = (key, x, y) => { const a = key && state.accounts[key.id]; tip.hidden = !a; if (a) { tip.textContent = `${key.name}, reset through ${boardOf(a, state.moved)}`; tip.style.transform = `translate(${Math.min(x + 16, innerWidth - tip.offsetWidth - 12)}px, ${y + 18}px)`; } };
  try { scene = KeyfallScene.createScene($('c'), { sound, onHover: hover }); }
  catch (e) { console.warn('No usable WebGL, so no falling keys. The list still works.', e); document.body.classList.add('flat'); scene = new Proxy({}, { get: () => () => document.createElement('canvas') }); }
  if (!broken) { idle(); hang(.024); } await scene.ready(); document.body.classList.add('ready'); if (still.matches) scene.settle();
  if (!document.body.classList.contains('flat')) setTimeout(() => { for (const [name, c] of [['--tiles', scene.tileSwatch()], ['--plaster', scene.wallSwatch()]]) c.toBlob(b => document.documentElement.style.setProperty(name, `url(${URL.createObjectURL(b)})`), 'image/jpeg', .85); }, 4000);
}
start();
