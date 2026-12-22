# Keyfall

**What falls when Google locks you out?**

![A steel hook on a blue plaster wall, heavy with brass keys. Someone holds a button, the hook tears out, and 39 of 50 keys land on the tiles.](assets/demo.gif)

**[Pull the hook out](https://harshdubey23.github.io/keyfall/)** on a made-up person, then on yourself.

Every account you have hangs from whoever can reset it. For most of them that is one mailbox. Keyfall hangs each login on the right hook, lets you tear a hook out, and shows you what lands on the floor.

Then it tells you which few logins to move first, how many keys each move saves, and opens the right settings page where it knows one.

There are two ways to hang your own keys:

- **Tap the services you use.** No file, works on a phone. Pick what each one resets through: a mailbox, your own domain or your phone number. One tap hangs the usual twelve, then you untap the ones you don't have.
- **Drop in a password manager export.** Every login at once.

WhatsApp, Telegram and anything else that opens with a texted code hang from your carrier. Pull that hook to see what a lost number costs you.

Then show someone. **Save the clip** films your own wall coming down, with blank tags, so nobody can tell which accounts they are. **Dare a friend** makes a link like `#39-50-Google`: how many fell, out of how many, and who did it.

## The chain most people miss

You buy a domain at Namecheap with your Gmail address. You use `you@yourname.dev` for GitHub, Stripe and work, and feel independent of Google.

Lose the Gmail account and you can no longer reset Namecheap. Lose Namecheap and the domain goes, along with every account that emails you there. Keyfall follows that chain. It also finds the worse version, where the registrar's reset emails go to the domain it holds.

In November 2026 Google suspended someone by accident and [said so](https://blog.google/innovation-and-ai/technology/safety-security/google-account-suspensions-recovery-update/): "We made a mistake with a user's account." Lockouts like these reached the front of Hacker News in the past month: [Wix](https://news.ycombinator.com/item?id=50962809), [Google](https://news.ycombinator.com/item?id=50936177), [Apple](https://news.ycombinator.com/item?id=50697631).

## Your passwords

You are right to be nervous about giving a web page this file. So:

- **Go offline first.** Load the page, turn off Wi-Fi, then drop the file. Or download [`index.html`](index.html) and open it from disk.
- **The browser enforces it.** The page's Content Security Policy blocks every request and only runs three scripts, each pinned by its SHA-256 hash. Trusted Types stop text from your file being turned into HTML. No policy can stop a page from navigating somewhere, which is why Wi-Fi off is the test to trust.
- **Passwords are never kept.** The importer uses the website, title and username columns. A test feeds it eight export formats and fails if a password, note or 2FA secret comes out.
- **Nothing is saved.** No storage, no cookies, no analytics. Close the tab and it is gone. The clip is filmed in your browser and only goes where you send it.
- **The code that sees your file is readable.** `index.html` holds three scripts. The first ([`src/core.js`](src/core.js)) reads the file, the last ([`src/ui.js`](src/ui.js)) runs the page, and neither is minified. The one in the middle is Three.js and the scene. It is handed the names to print on tags and hooks, and nothing else.
- **You can rebuild it.** `npm ci && npm run build` produces the same `index.html`, and CI fails if it doesn't.

Delete the CSV afterwards. It holds every password you own in plain text.

## Works with

CSV exports from Chrome, Edge, Brave, Firefox, Bitwarden, 1Password, Apple Passwords, Proton Pass, LastPass and KeePassXC. Any CSV with website and username columns should work.

Accounts where you press "Sign in with Google" are not in any password manager. Paste them in, one per line, from [your Google connections page](https://myaccount.google.com/connections).

## What it can't see

- **Recovery settings.** Keyfall knows your login email. If a site also has your phone number or a second address, that key may survive.
- **The difference between "gone" and "gone later".** When a mailbox goes, a password still opens most doors until you need a reset link or an emailed code. Keyfall counts the two separately.
- **Logins with a plain username.** Nothing in the export says who resets them, so they get their own hook and never fall.
- **Authenticator apps.** No export records which accounts use one.
- **Phone numbers, mostly.** One counts if it is your username or if you hang the key on it yourself. Any ten-digit username is taken for a phone number, so a ten-digit customer number ends up on the wrong hook.
- **Unusual domains.** Sites are grouped with a short suffix list, not the full Public Suffix List.

## Development

```sh
npm ci
npm run build   # src/ -> index.html
npm test
npx playwright-core install chromium firefox webkit
npm run e2e     # opens the real page in all three, and attacks it
```

The keys are real-time 3D, with about 70 lines of [homemade physics](src/physics.js) instead of an engine. Without WebGL the counts and the plan still work. If you ask your system for reduced motion, nothing falls, it is just on the floor.

Providers, registrars and the "move first" categories are three short lists at the top of `src/core.js`. Services and their settings links are at the top of `src/ui.js`. If yours is missing, that is a one-line pull request.

## Licence

MIT. Three.js and the two embedded fonts have [their own licences](THIRD_PARTY.md).
