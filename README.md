# House tour

A password-locked website that shows an interactive 3D house.

## What is in here
| Path | What it is |
|---|---|
| `docs/` | The website itself. Every file of the model is encrypted. Only the password page is readable |
| `tools/build.mjs` | Turns the model's files into the locked website |
| `tools/lock.html` | The password page |

The address ending in `#tour` opens the guided walkthrough right after the password.

## Rules
- **Never commit the readable model, drawings, or the password.** `model/` is ignored by git for this reason. A website and its repository can both be public, and git keeps old versions, so a file committed once stays findable.
- The model is edited elsewhere. This repository only holds the locked copy.

## Publish an update
1. Put the finished model files in `model/`: the page, scripts, light files, `people.json`, `tex/` and `photos/`.
2. `npm install`
3. `HOUSE_PASSWORD='the family password' npm run build`
4. Commit and push `docs/`.

## Decisions and why
- **Encrypted files, not just a password box.** GitHub's hosting hands every file to anyone who asks. A password box alone would leave the files readable behind it. Here the browser unlocks them with the password (AES-256-GCM, key from PBKDF2 with 600,000 rounds).
- **The password carries all of the protection.** Anyone can download the locked files and guess on their own computer, with no limit on tries. Several random words are the strongest choice.
- **"Remember on this device"** stores the unlocking key in that browser. Changing the password makes every device ask again.
- **No outside services.** The 3D library and the font are included, so the site keeps working if another company's server changes.
- **Changing the password does not lock out someone who saved a copy earlier.** Nothing can take back what a person has already opened.

What would change this approach: a need for separate logins, or for removing one person without affecting the others. That needs a host with real accounts.
