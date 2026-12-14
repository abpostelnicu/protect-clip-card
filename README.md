# Protect Clip Card

A single-camera Home Assistant dashboard card. Watch the live stream, then choose a recorded UniFi Protect event from a horizontal filmstrip. The recording plays in place. Use Replay or Go Live when it finishes.

## Requirements

- Home Assistant 2026.12 or newer with the built-in UniFi Protect integration.
- A Protect connection with a local user who can read camera media. Check that the camera has playable event clips in Home Assistant's Media browser. API-key-only mode does not provide event media.
- A browser that can decode the camera's video format. Recordings are not transcoded.

## Setup

Add the GitHub repository as a dashboard resource through Settings → Marketplace. Install the release and reload the frontend. Alternatively, extract the release ZIP and serve both JavaScript files from the same directory; register `protect-clip-card.js` as a module, not `media.js`.

```yaml
type: custom:protect-clip-card
camera_entity: camera.example
```

Use the enabled camera entity that Home Assistant associates with the camera's Media browser thumbnail. If the integration cannot identify exactly one folder for that camera, the card will not guess or show another camera's recordings.

## Playback and privacy

- The camera opens muted. Choose a date, scroll for older events, or select a thumbnail. The date and time are the recorder listing's local date and time.
- This is an event browser, not a continuous timeline. History depends on the recorder's retention, Media browser limit and permissions. A busy recorder can hit the limit before filtering by camera. Check busy days against Protect and adjust the integration's Media browser limit if required. Larger limits use more memory.
- In portrait on phones the recording strip leaves room for the Home Assistant header, device safe areas and a floating bottom navigation bar.
- On iPhones with video-only fullscreen, recordings fill the app window instead of opening each short section in a separate native player. Tap the upper-right exit icon to return without restarting playback. Live video still uses native fullscreen.
- Thumbnails load near the viewport. The player prepares the first two short MP4 sections before playback, skips overlapping keyframe footage and keeps the next section ready. Starting can take a little longer. The seek bar covers the entire event. Slow connections can still pause between sections. Choosing another clip or leaving the view releases both buffers.
- Uses the existing authenticated Home Assistant session. No external media services, separate camera credentials, automatic recording, device controls or permanent clip archive. A dashboard is not an access-control mechanism.
