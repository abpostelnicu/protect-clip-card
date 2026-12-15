import {
  BlobSource, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource,
  Input, MP4, Mp4OutputFormat, Output, StreamTarget,
} from 'mediabunny';
import { MediaError } from './media.js';

/*!
 * Includes Mediabunny 1.66.5, Copyright (c) 2026-present, Vanilagy and contributors.
 * Mozilla Public License 2.0: https://mozilla.org/MPL/2.0/
 * Unmodified library source: https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz
 */
function identical(a, b) {
  return a.byteLength === b.byteLength && a.every((value, i) => value === b[i]);
}

// Protect starts each export at a keyframe. Match actual encoded samples, not rounded wall-clock
// boundaries. Silence can repeat: of the exact matches take the one nearest the expected time.
function align(previous, packets, expectedShift) {
  let best;
  const { packets: prior, shift } = previous;
  for (let n = Math.min(prior.length, packets.length); n > 0; n--) {
    const offset = prior.length - n;
    const candidate = shift + prior[offset].timestamp - packets[0].timestamp;
    const error = Math.abs(candidate - expectedShift);
    if (error > .25 || (best && best.error <= error)) continue;
    let i = 0;
    while (i < n && identical(prior[offset + i].data, packets[i].data)) i++;
    if (i === n) best = { shift: candidate, skip: n, error };
  }
  if (!best) throw new MediaError('Recording sections do not match.');
  return best;
}

async function readTrack(track) {
  if (!track) return null;
  const codec = await track.getCodec();
  const config = await track.getDecoderConfig();
  if (!codec || !config) throw new MediaError('Unsupported recording format.');
  const packets = [];
  for await (const packet of new EncodedPacketSink(track).packets()) packets.push(packet);
  if (!packets.length) throw new MediaError('Empty recording track.');
  const end = Math.max(...packets.map((p) => p.timestamp + p.duration));
  return { codec, config, packets, end };
}

async function append(track, previous, source, shift, signal) {
  if (previous && (previous.codec !== track.codec || previous.config.codec !== track.config.codec ||
      !identical(new Uint8Array(previous.config.description), new Uint8Array(track.config.description)))) {
    throw new MediaError('Recording format changed.');
  }
  const join = previous ? align(previous, track.packets, shift) : { shift, skip: 0 };
  track.shift = join.shift;
  for (let i = join.skip; i < track.packets.length; i++) {
    signal.throwIfAborted();
    const packet = track.packets[i];
    await source.add(packet.clone({ timestamp: packet.timestamp + join.shift }),
      !previous && !i ? { decoderConfig: track.config } : undefined);
  }
}

export async function remux(parts, load, handle, signal, limit) {
  signal.throwIfAborted();
  let blob = new Blob();
  const writable = handle ? await handle.createWritable() : new WritableStream({
    write({ data, position }) {
      if (position + data.length > limit) throw new MediaError('File too large for this browser.');
      // The MP4 writer revisits the header at the end. Keep immutable slices rather than copying the movie.
      const padding = new Uint8Array(Math.max(0, position - blob.size));
      blob = new Blob([blob.slice(0, position), padding, data, blob.slice(position + data.length)]);
    },
  });
  const target = new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 });
  const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: false }) });
  let videoSource, audioSource, lastVideo, lastAudio;
  try {
    for (const part of parts) {
      signal.throwIfAborted();
      const input = new Input({ formats: [MP4], source: new BlobSource(await load(part)) });
      try {
        const video = await readTrack(await input.getPrimaryVideoTrack());
        const audio = await readTrack(await input.getPrimaryAudioTrack());
        if (!video || (lastVideo && Boolean(audio) !== Boolean(lastAudio))) {
          throw new MediaError('Missing recording track.');
        }
        if (!videoSource) {
          videoSource = new EncodedVideoPacketSource(video.codec);
          output.addVideoTrack(videoSource);
          if (audio) {
            audioSource = new EncodedAudioPacketSource(audio.codec);
            output.addAudioTrack(audioSource);
          }
          await output.start();
        }
        // Keep the first keyframe for decoding, with an MP4 edit list hiding its lead-in.
        const shift = part.end - video.end;
        await Promise.all([
          append(video, lastVideo, videoSource, shift, signal),
          audio && append(audio, lastAudio, audioSource, shift, signal),
        ]);
        if (Math.abs(video.end + video.shift - part.end) > .25 ||
            (audio && Math.abs(audio.end + audio.shift - part.end) > .5)) {
          throw new MediaError('Incomplete recording.');
        }
        lastVideo = video;
        lastAudio = audio;
      } finally {
        input.dispose();
      }
    }
    signal.throwIfAborted();
    await output.finalize();
    return handle ? handle.getFile() : blob;
  } catch (error) {
    await output.cancel();
    throw error;
  }
}
