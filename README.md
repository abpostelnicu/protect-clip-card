# Protect Clip Card

A single-camera Home Assistant dashboard card. Watch the live stream, then choose a recorded UniFi Protect event from a horizontal filmstrip. The recording plays in place. Use Replay or Go Live when it finishes.

## Requirements

- Home Assistant 2026.12 or newer with the built-in UniFi Protect integration.
- A Protect connection with a local user who can read camera media. Check that the camera has playable event clips in Home Assistant's Media browser. API-key-only mode does not provide event media.
- A browser that can decode the camera's video format. Recordings are not transcoded.

## Setup

Add the GitHub repository as a dashboard resource through Settings → Marketplace. Install the release and reload the frontend. Alternatively, extract the entire release ZIP into one directory. Register only `protect-clip-card.js` as a module and keep its companion scripts alongside it.

```yaml
type: custom:protect-clip-card
camera_entity: camera.example
```

Use the enabled camera entity that Home Assistant associates with the camera's Media browser thumbnail. If the integration cannot identify exactly one folder for that camera, the card will not guess or show another camera's recordings.

## Download a recording

Select a finished event, then tap the download icon next to mute. It works inline and in fullscreen, even when paused or at Replay. Viewing a recording never starts a download. The file contains the recorded audio, if present, even if the player is muted.

- **iPhone:** Wait for **Save or Share** and tap it. Choose **Save to Files** or **Save Video** if iOS offers it. If file sharing is unavailable, use **Save File**.
- **Desktop:** The browser normally downloads the MP4 directly. For a larger file, select **Save File** when prompted and choose a destination.
- Tap **Cancel** during preparation. Switching recordings, going live or leaving the player cancels a pending export. Seeking and changing fullscreen mode do not. An unclaimed file expires after five minutes.
- If the transfer fails, choose **Retry**. Expired recordings and access errors require selecting an available clip. If the browser cannot use temporary file storage, exports over 192 MiB require a browser with that capability.

The file is named from the camera and local recording time, with a numeric suffix for events in the same second. Only the selected event is requested, using the same viewer's Home Assistant connection. A downloaded copy can outlast recorder retention. Keep it private.

Short clips use Protect's full-event MP4. For longer events, the player fetches smaller overlapping time ranges and matches their encoded samples on the device. It writes one MP4 without re-encoding. If sections do not match, it refuses the export rather than handing off a partial file.

## Playback and privacy

- The camera opens muted. Choose a date, scroll for older events, or select a thumbnail. The date and time are the recorder listing's local date and time.
- This is an event browser, not a continuous timeline. History depends on the recorder's retention, Media browser limit and permissions. A busy recorder can hit the limit before filtering by camera. Check busy days against Protect and adjust the integration's Media browser limit if required. Larger limits use more memory.
- In portrait on phones the recording strip leaves room for the Home Assistant header, device safe areas and a floating bottom navigation bar.
- On iPhones with video-only fullscreen, recordings fill the app window instead of opening each short section in a separate native player. Tap the upper-right exit icon to return without restarting playback. Live video still uses native fullscreen.
- Thumbnails load near the viewport. The player prepares the first two short MP4 sections before playback, skips overlapping keyframe footage and keeps the next section ready. Starting can take a little longer. The seek bar covers the entire event. Slow connections can still pause between sections. Choosing another clip or leaving the view releases both buffers.
- Uses the existing authenticated Home Assistant session. No external media services, separate camera credentials, automatic recording, device controls or permanent clip archive. A dashboard is not an access-control mechanism.

## Build locally

Use Node.js 22 or later. Run `npm ci --ignore-scripts`, `npm test`, then `npm run build` in a clean checkout. Package the contents of `dist/` at the root of `protect-clip-card.zip`. Publish the ZIP, not the unbundled sources, as the release asset.

The long-recording module bundles [Mediabunny 1.66.5 source](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz) (copyright Vanilagy and contributors, [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/)). The library is unmodified and loaded locally on demand. No CDN is used.
