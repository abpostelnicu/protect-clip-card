import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Input, BlobSource, MP4, EncodedPacketSink, BufferTarget, Output, Mp4OutputFormat,
  EncodedPacket, EncodedAudioPacketSource, EncodedVideoPacketSource,
} from 'mediabunny';
import { remux } from './remux.js';

// Tiny identifiable packets for testing the muxer without storing any footage.
async function windowFile(from, to, audio = true) {
  const target = new BufferTarget();
  const output = new Output({ target, format: new Mp4OutputFormat() });
  const picture = new EncodedVideoPacketSource('avc');
  const sound = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(picture);
  if (audio) output.addAudioTrack(sound);
  await output.start();
  for (let n = from; n < to; n++) {
    const packet = (data) => new EncodedPacket(Uint8Array.from(data), 'key', n - from, 1);
    await Promise.all([
      picture.add(packet([0, 0, 0, 2, 0x65, n]), { decoderConfig: {
        codec: 'avc1.42001e', codedWidth: 320, codedHeight: 180, description: Uint8Array.of(1, 66, 0, 30, 255, 224, 0),
      } }),
      audio && sound.add(packet([n]), { decoderConfig: {
        codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, description: Uint8Array.of(17, 136),
      } }),
    ]);
  }
  await output.finalize();
  return new Blob([target.buffer]);
}

const sections = [{ end: 6 }, { end: 12 }, { end: 13 }];
const save = (load, limit = 100000) => remux(sections, load, null, new AbortController().signal, limit);

test('save a short last section with different keyframe offsets and the original audio exactly once', async () => {
  const file = await save(({ end }) => windowFile(({ 6: 0, 12: 3, 13: 10 })[end], end));
  const input = new Input({ source: new BlobSource(file), formats: [MP4] });
  try {
    for (const track of [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()]) {
      const samples = [];
      for await (const packet of new EncodedPacketSink(track).packets()) samples.push([packet.timestamp, packet.data.at(-1)]);
      assert.deepEqual(samples, Array.from({ length: 13 }, (_, i) => [i, i]));
    }
  } finally {
    input.dispose();
  }
});

test('reject unmatched sections, lost audio, a cancelled export or an exhausted buffer instead of saving part of a clip', async () => {
  await assert.rejects(save(({ end }) => windowFile(0, 6)), /do not match/);
  await assert.rejects(save(({ end }) => windowFile(0, end, end === 6)), /Missing recording track/);
  await assert.rejects(save(({ end }) => windowFile(0, end), 64), /too large/);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(remux(sections, null, null, stop.signal, 1000), { name: 'AbortError' });
});
