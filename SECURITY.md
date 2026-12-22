# Security

Keyfall reads files that contain passwords, so please report holes privately: [open a private report](https://github.com/HarshDubey23/keyfall/security/advisories/new).

What counts:

- anything that gets data out of the page, or keeps it after the tab closes
- a crafted CSV that runs code or adds HTML
- a password, note or 2FA secret that survives the import
- an `index.html` that differs from what `npm ci && npm run build` produces

`test/e2e.mjs` tries the first three in Chromium, Firefox and WebKit on every push. CI checks the fourth.

Browser extensions can read any page you open, this one included. Keyfall cannot protect you from those.
