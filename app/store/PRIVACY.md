# GG Coder for iPhone: Privacy Policy

_Last updated: 11 December 2026_

GG Coder for iPhone ("the app") is made by Ken Kai. It's a companion to the GG Coder app on your own computer. This policy explains what the app handles and where it goes.

## The short version

- No account, no sign-in, no ads, no analytics, no tracking.
- What you see and send in the app travels between your phone and your own computer, end-to-end encrypted.
- We don't sell, share or look at your data, and we can't: we never hold the keys.

## What the app handles

**Your conversations and work.** Messages, replies, plans, file names, code and anything else shown in the app come from GG Coder on your computer. They travel between your phone and your computer, encrypted end to end (X25519 key agreement, ChaCha20-Poly1305). When your phone and computer aren't on the same network, they pass through our relay service, which runs on Cloudflare. The relay forwards sealed messages as they arrive. It can't read them and doesn't save them.

**Pairing.** When you scan the code your computer shows, the app stores the pairing keys in your phone's Keychain. The relay keeps short-lived access grants so that only your paired devices can join your connection. The grants contain no personal information and are deleted when they expire.

**Notifications.** If you allow notifications, your computer can let you know when a run finishes or GG Coder needs your answer, even with the app closed. Your phone gives our relay its Apple push token, which the relay keeps only for as long as the phone is paired. Your computer seals each notification's text with a key that only your phone holds (ChaCha20-Poly1305). The relay and Apple's push service carry that sealed text and a generic "GG Coder" banner. Neither can read what it says: your phone opens it when it arrives. The relay deletes the push token when you unpair, turn notifications off, or Apple reports the token is no longer valid. You can choose which notifications you get, or turn them off, in the app's Settings.

**Camera.** The camera is used only to scan the pairing code. Images are not saved or sent anywhere.

**Local network.** The app may look for GG Coder on your local network so it can connect directly.

**On your phone.** Settings and recent content are stored on your device so the app opens quickly. Deleting the app removes them. The pairing keys stay in your phone's Keychain until you unpair in Settings, so unpair before deleting the app if you want them gone.

## Service providers

The relay runs on Cloudflare, which handles network traffic (including IP addresses) to deliver it, under its own privacy policy: https://www.cloudflare.com/privacypolicy/. We don't turn on request logging for the relay.

Notifications are delivered by the Apple Push Notification service, under Apple's privacy policy: https://www.apple.com/legal/privacy/. Apple sees the push token and the sealed notification, not its text.

## Children

The app is a developer tool and isn't directed at children under 13.

## Your choices

Unpair your phone in Settings to remove the pairing keys, then delete the app to remove everything else it stores. Since we don't collect personal data, there's nothing on our side to access or delete. Questions: open an issue at https://github.com/KenKaiii/gg-framework/issues.

## Changes

If this policy changes, we'll update the date above and the policy at this address.
