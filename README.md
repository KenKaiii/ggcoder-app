<p align="center">
  <img src="app/ios/NitroUI/Assets.xcassets/AppIcon.appiconset/icon-1024.png" alt="GG Coder app icon" width="112">
</p>

<h1 align="center">GG Coder for iPhone</h1>

<p align="center"><strong>Your agents keep shipping. You go outside.</strong></p>

<p align="center">
  <img src="app/store/screenshots/iphone-1-home.png" alt="Home: every channel, captain and coder" width="250">
  <img src="app/store/screenshots/iphone-2-captain.png" alt="A captain reporting in" width="250">
  <img src="app/store/screenshots/iphone-4-site.png" alt="A coder asking you a question" width="250">
</p>

<p align="center">
  <a href="https://testflight.apple.com/join/gHGMuU1K"><strong>Join the beta on TestFlight →</strong></a>
</p>

[GG Coder](https://github.com/KenKaiii/gg-framework) does the work on your computer. This puts the whole crew in your pocket.

- **See it all.** Every channel, captain and coder, live.
- **Unblock in seconds.** Answer, approve, stop, or send the next job. One thumb.
- **Miss nothing.** Full replies, code, plans, proofs and PRs, just like the desktop.
- **Actually private.** End-to-end encrypted. The relay in the middle only ever sees noise.

## Get going

1. Get [GG Coder](https://github.com/KenKaiii/gg-framework/releases/latest) on your computer.
2. Join the [TestFlight beta](https://testflight.apple.com/join/gHGMuU1K) on your iPhone.
3. On your computer: **Settings → Phone → Show code**. Scan it. You're in.

## Hack on it

```bash
cd app && bun install && bun run ios
```

`app/` is the phone app. `relay/` is the tiny Cloudflare Worker that passes sealed messages between phone and computer.

AGPL-3.0
