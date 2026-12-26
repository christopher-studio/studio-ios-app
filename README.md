# studio-ios-app

Capacitor project that wraps STUDIO (https://christopher-studio.github.io/)
as an iOS app. The app **bundles the website's CORE tier on-device** (every
room's pages and data — the same set the website's own offline mode calls
CORE), so the portal and all rooms run fully offline. It is not a remote-URL
wrapper: no `server.url` is set.

- appId: `io.github.christopherstudio.studio`
- appName: `STUDIO`
- Capacitor 7, iOS deployment target 14.0

## How the web assets work

`www/` (~317 MB, 1,161 files) is **not stored in this repo**. Instead:

- `bundle/bundle-files.json` is the exact list of website files that go
  into the app (path + byte size).
- `tools/assemble.cjs` copies those files out of a checkout of the
  website repo and verifies every file's size against the list. It fails
  loudly if the site has drifted from the list.
- `tools/build-bundle-list.cjs` regenerates the list from a website
  checkout (the site's `sw.js` CORE set + documented manual additions +
  the HTML reference closure). Run it when the site changes shape,
  review the diff, and commit the updated list.

## Running the build (GitHub Actions)

The workflow `.github/workflows/ios-build.yml` runs on `workflow_dispatch`
and on pushes to `main`. It:

1. checks out this repo and the public website repo side by side,
2. installs dependencies (`npm ci`),
3. assembles `www/` from the website checkout,
4. runs `npx cap sync ios`,
5. builds an **unsigned** simulator build and an **unsigned** `.xcarchive`
   (`CODE_SIGNING_ALLOWED=NO` throughout) and uploads the app bundle as
   the `studio-ios-unsigned` artifact.

To run it manually: open the repo's **Actions** tab → **iOS build
(unsigned)** → **Run workflow**.

Local equivalent (macOS, after cloning both repos side by side):

```sh
npm ci
node tools/assemble.cjs --site ../christopher-studio.github.io
npx cap sync ios
```

## Not done yet (owner steps)

- Apple Developer Program enrollment (US$99/year) — required before any
  signing, TestFlight, or App Store submission. Until then every build
  here stays unsigned.
- Production work tracked in the project record: FULL-tier media
  fallback handler, Capacitor plugins (StatusBar / SplashScreen / App /
  Share), and bundle-size reduction.
