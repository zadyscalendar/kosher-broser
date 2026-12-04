# Kosher Web Browser: setup

## Read this first
- **The Android launcher fix (step 4) is required.** With only the intent filter, a link tapped in
  WhatsApp opens the outside site directly and never reaches the filter.
- **All site scripts are removed**, not only ad scripts. A proxied script would run on your app's own
  address and could get around the filter. Sites that need JavaScript will look broken or empty.
- **No sign-in, cart or checkout** through the proxy. Large stores often refuse server requests.
- **Banks open outside the filter**, in a Chrome tab that shows an address bar. Android cannot hide
  that bar for a site you do not own, and links followed inside it are not filtered.
- **The image check is a guess, not a guarantee.** It can unblur an immodest picture (for example, a
  person seen from behind) and it keeps many harmless grey or beige products blurred. For no risk,
  move shopping sites to `text_only`.
- **Approved sites are trusted.** Their page text is not word-scanned. Wikipedia in `text_only` can
  still show explicit text. News sites in `jewish_full` show all their images, including image ads.
- A YouTube embed can show suggested videos inside its frame.
- PDFs are shown as the site made them, pictures included.
- Vercel's free Hobby plan is for personal, non-commercial use.
- This is not a substitute for a professionally supervised phone filter.

## 1. Rules repo (private)
1. On GitHub create a **private** repo `kosher-rules` and upload `kosher-rules/filter-config.json`.
2. Change `adminPin` from 1234.
3. GitHub → Settings → Developer settings → Fine-grained tokens: only `kosher-rules`,
   permission **Contents: Read-only**. Copy the token. Note its expiry date: after it expires the
   filter blocks everything once the cached copy is gone.

## 2. App repo and Vercel
1. Create a second repo and upload everything inside `kosher-browser/`, including `public/.well-known`.
   `filter-config.json` here is only used if `GITHUB_RULES_RAW_URL` is not set. Keep that repo private.
2. vercel.com → Add New → Project → import it (preset: Next.js).
3. Add environment variables:
   - `GITHUB_RULES_RAW_URL` = `https://raw.githubusercontent.com/YOUR_USER/kosher-rules/main/filter-config.json`
   - `GITHUB_TOKEN` = the token
   - `PROXY_SECRET` = any long random text
   - `ADMIN_PIN` (optional, longer PIN)
4. Deploy. Use the production domain, e.g. `https://YOUR_PROJECT.vercel.app`.
5. Next.js has announced a security release for December 15, 2026. After it, redeploy without the
   build cache so the patched version is installed.

## 3. PWABuilder
1. Open pwabuilder.com, enter the production URL, Start.
2. Package For Stores → Android → **All Settings**.
3. Package ID e.g. `app.vercel.yourproject.twa`; display mode Standalone; turn **on** the option to
   include the source code; let it create a new signing key.
4. Download the zip. **Back up `signing.keystore` and `signing-key-info.txt`.** Never commit them.
5. Copy the `assetlinks.json` from the zip over `public/.well-known/assetlinks.json`, push, and check
   that `https://YOUR_PROJECT.vercel.app/.well-known/assetlinks.json` shows your fingerprint.

## 4. Default-browser change (required)
The APK in the zip cannot be edited directly. Rebuild it from the source with Android Studio (free).
1. Open the source folder in Android Studio.
2. `app/src/main/AndroidManifest.xml`: add the block from `android/AndroidManifest-snippet.xml`.
3. `app/src/main/java/.../LauncherActivity.java`: apply `android/LauncherActivity.java`, with your host.
4. Build → Generate Signed App Bundle / APK → APK → choose **the same** `signing.keystore`
   (alias and passwords are in `signing-key-info.txt`) → release.
5. Install that APK (not the original). Uninstall the original first if it is installed.

If the download has no source folder, run PWABuilder again with the source option on.

## 5. On the phone
1. Keep Chrome installed and updated: the app runs on it.
2. Settings → Apps → Default apps → Browser app → Kosher.
3. Pin the app, or use an MDM in kiosk mode. Hide Chrome and other browsers, or a user can simply open them.

## 6. Acceptance test (do all before relying on it)
| Do this | Expected |
|---|---|
| Open the app | Full screen, no address bar |
| Tap `https://example.com` in WhatsApp | Opens in this app, shows Blocked |
| Tap `https://matzav.com` in WhatsApp | Opens in this app, filtered |
| Type `youtube.com` | Blocked |
| Open a wikipedia.org article | Text only |
| Open chase.com | Bank card |
| Open an Amazon page | Images blurred or checked one by one |
| Search `casino` | Refused |
| Open a PDF on an approved site | Pages shown, no download prompt |

## Editing rules
Edit `filter-config.json` on GitHub. Changes apply within about a minute. A mistake in the JSON keeps
the last good copy for a while and then blocks everything, so check it in the Admin tester.

## Troubleshooting
- Address bar visible: the fingerprint or package name in `assetlinks.json` does not match the APK.
- A feed is listed as not loading: that publisher changed the address or blocks servers. Edit its URL.
- Search says DuckDuckGo is refusing: it limits server traffic. Wait and retry.
- Few search results: strict mode hides every site that is not approved.
