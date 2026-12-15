// HA's UniFi Protect media source. All camera and event identifiers stay in memory.
export const ROOT = 'media-source://unifiprotect';
const CAMERA = /^media-source:\/\/unifiprotect\/([\w-]+):browse:([\w-]+)$/;
const EVENT = /^media-source:\/\/unifiprotect\/([\w-]+):event:([\w-]+)$/;
const two = (value) => String(value).padStart(2, '0');

export class MediaError extends Error {}

export async function children(call, id) {
  const result = await call({ type: 'media_source/browse_media', media_content_id: id });
  if (!Array.isArray(result?.children)) throw new MediaError('Missing Protect media folder.');
  if (/\bTRUNCATED\b/.test(result.title)) {
    const range = /:(all|motion|smart|audio|ring):range:(\d{4}):(\d{1,2}):(\d{1,2})$/.exec(id);
    const scope = range ? ` (${range[2]}-${two(range[3])}-${two(range[4])}, ${range[1]})` : '';
    throw new MediaError(`Protect returned a partial event list${scope}.`);
  }
  return result.children;
}

export async function cameras(call) {
  const folders = [];
  for (const entry of await children(call, ROOT)) {
    if (/^media-source:\/\/unifiprotect\/[\w-]+:browse$/.test(entry.media_content_id)) {
      folders.push(...await children(call, entry.media_content_id));
    } else folders.push(entry);
  }
  return folders.filter((item) => {
    const match = CAMERA.exec(item.media_content_id);
    return match && match[2] !== 'all' && item.can_expand;
  });
}

export async function archive(call, folders, entity) {
  if (!/^camera\.\w+$/.test(entity)) throw new MediaError('Expected a camera entity.');
  const matches = folders.filter((x) => x.thumbnail?.split('?')[0] === `/api/camera_proxy/${entity}`);
  if (matches.length !== 1) throw new MediaError('No unique Protect folder for this camera.');
  const id = matches[0].media_content_id;
  const [, nvr, camera] = CAMERA.exec(id);
  const types = (await children(call, id)).map((x) => x.media_content_id);
  const kinds = ['motion', 'smart', 'audio', 'ring'].filter((kind) => types.includes(`${id}:${kind}`));
  const primary = types.includes(`${id}:all`) ? 'all' : kinds[0];
  if (!primary || !kinds.length || types.some((type) => ![...kinds, 'all'].some((kind) => type === `${id}:${kind}`))) {
    throw new MediaError('Unsupported Protect event types.');
  }
  const months = [];
  for (const folder of await children(call, `${id}:${primary}`)) {
    const match = /:range:(\d{4}):(\d{1,2})$/.exec(folder.media_content_id);
    if (match) months.push(`${match[1]}-${two(match[2])}`);
  }
  return { id, nvr, camera, name: matches[0].title, kinds, primary, months: months.sort() };
}

export async function days(call, source, month) {
  if (!source.months.includes(month)) throw new MediaError('Month outside the archive.');
  const [year, m] = month.split('-');
  const folders = await children(call, `${source.id}:${source.primary}:range:${year}:${Number(m)}`);
  return folders.flatMap((folder) => {
    const day = /:range:\d{4}:\d{1,2}:(\d{1,2})$/.exec(folder.media_content_id)?.[1];
    return day ? [`${month}-${two(day)}`] : [];
  }).sort();
}

export function dayPath(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day) throw new MediaError('Expected a date (YYYY-MM-DD).');
  return day.split('-').map(Number).join(':');
}

export async function clips(call, source, day) {
  const matches = new Map();
  // Protect limits the whole recorder before filtering by camera. Query each type separately.
  for (const kind of source.kinds) {
    const entries = await children(call, `${source.id}:${kind}:range:${dayPath(day)}`);
    for (const item of entries) {
      const id = item.media_content_id;
      const match = EVENT.exec(id);
      if (match?.[1] !== source.nvr || !item.can_play || item.media_content_type !== 'video/mp4') {
        throw new MediaError('Unexpected event in Protect media.');
      }
      // Never display the provider title: the suffix may contain identifying information.
      const clock = /\b([01]\d|2[0-3]):[0-5]\d:[0-5]\d\b/.exec(item.title)?.[0];
      if (!clock) throw new MediaError('Unsupported Protect timestamp.');
      const thumbnail = `/api/unifiprotect/thumbnail/${source.nvr}/${match[2]}`;
      matches.set(id, { id, day, clock, thumbnail: `${thumbnail}?width=256&height=144` });
    }
  }
  const items = [...matches.values()].reverse().sort((a, b) => b.clock.localeCompare(a.clock));
  // Different events can have the same displayed second. Never put their internal IDs in filenames.
  let previous;
  let ordinal = 0;
  for (const item of items) {
    if (item.clock !== previous) ordinal = 0;
    item.ordinal = ++ordinal;
    previous = item.clock;
  }
  return items;
}

export async function resolveClip(call, source, item, origin) {
  if (!source?.nvr || !source.camera || EVENT.exec(item.id)?.[1] !== source.nvr) throw new MediaError('Unexpected clip source.');
  const media = await call({ type: 'media_source/resolve_media', media_content_id: item.id });
  const url = new URL(media.url, origin);
  const base = `/api/unifiprotect/video/${source.nvr}/${source.camera}/`;
  if (media.mime_type !== 'video/mp4' || url.origin !== origin || url.username || url.password ||
      !url.pathname.startsWith(base) || !/^[0-9T:+.-]+\/[0-9T:+.-]+$/.test(url.pathname.slice(base.length))) {
    throw new MediaError('The recording does not match this camera.');
  }
  return url.pathname;
}

export function recordingName(source, clip) {
  const name = (source.name || '').normalize('NFKC').replace(/\s+High Resolution Channel$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 48).replace(/^-+|-+$/g, '');
  const camera = !name || /[0-9a-f]{12,}/i.test(name.replaceAll('-', '')) ? 'Camera' : name;
  const suffix = clip.ordinal > 1 ? `-${clip.ordinal}` : '';
  return `${camera}_${clip.day}_${clip.clock.replaceAll(':', '-')}${suffix}.mp4`;
}

const BUFFER_LIMIT = 192 * 1024 * 1024;

async function fetchVideo(hass, path, signal, progress) {
  signal.throwIfAborted();
  const response = await hass.fetchWithAuth(path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    cache: 'no-store', redirect: 'error', mode: 'same-origin',
  });
  if (response.status === 401 || response.status === 403) throw new MediaError('Access denied.');
  if (response.status === 404 || response.status === 410) throw new MediaError('Recording expired or unavailable.');
  if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'video/mp4' || !response.body) {
    throw new MediaError('MP4 unavailable.');
  }
  const length = Number(response.headers.get('content-length'));
  let bytes = 0;
  const stream = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > BUFFER_LIMIT) throw new MediaError('File too large for this browser.');
      if (length) progress(Math.min(1, bytes / length));
      controller.enqueue(chunk);
    },
  }), { signal });
  const blob = await new Response(stream).blob();
  signal.throwIfAborted();
  if (!bytes || bytes !== blob.size || bytes !== length || await blob.slice(4, 8).text() !== 'ftyp') {
    throw new MediaError('Incomplete recording.');
  }
  return blob;
}

// A private WebKit session can advertise file storage without actually granting it.
async function temporaryFile() {
  if (!globalThis.navigator?.storage?.getDirectory || !globalThis.FileSystemFileHandle?.prototype.createWritable) return null;
  let directory;
  try {
    directory = await navigator.storage.getDirectory();
  } catch (error) {
    if (['UnknownError', 'NotAllowedError', 'SecurityError', 'InvalidStateError'].includes(error.name)) return null;
    throw error;
  }
  const key = `clip-${crypto.randomUUID()}.mp4`;
  const handle = await directory.getFileHandle(key, { create: true });
  return { handle, release: () => directory.removeEntry(key) };
}

export async function downloadRecording(hass, source, clip, origin, signal, progress) {
  const path = await resolveClip((msg) => hass.callWS(msg), source, clip, origin);
  signal.throwIfAborted();
  const [from, to] = path.split('/').slice(-2).map(Date.parse);
  const seconds = (to - from) / 1000;
  if (!Number.isFinite(seconds) || seconds < 0) throw new MediaError('Invalid recording.');
  const name = recordingName(source, clip);
  const result = (blob, temp) => ({
    file: new File([blob], name, { type: 'video/mp4' }), seconds, disk: Boolean(temp),
    release: () => temp?.release(),
  });
  // A whole MP4 can stall over a remote connection. Keep the precise event export for short clips.
  if (seconds <= 10) {
    const [, nvr, event] = EVENT.exec(clip.id);
    return result(await fetchVideo(hass, `/api/unifiprotect/video/${nvr}/${event}`, signal, progress));
  }
  const { remux } = await import('./remux.js');
  signal.throwIfAborted();
  const temp = seconds >= 30 ? await temporaryFile() : null;
  const load = (part) => fetchVideo(hass, part.path, signal, (value) => {
    progress((part.offset + (part.end - part.offset) * value) / seconds);
  });
  try {
    const blob = await remux(clipParts(path, 1), load, temp?.handle, signal, BUFFER_LIMIT);
    signal.throwIfAborted();
    return result(blob, temp);
  } catch (error) {
    await temp?.release();
    throw error;
  }
}

// The proxy takes time windows, not byte ranges. Extra overlap is only for verifying download joins.
export function clipParts(path, overlap = 0) {
  const [, base, from, to] = path.match(/^(.*\/)([^/]+)\/([^/]+)$/);
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new MediaError('Invalid event duration.');
  const stamp = (t) => new Date(t).toISOString().replace('.000Z', '+00:00');
  const parts = [];
  for (let time = start; time < end; time += 6000) {
    const until = Math.min(time + 6000, end);
    parts.push({
      offset: (time - start) / 1000, end: (until - start) / 1000,
      path: `${base}${time === start ? from : stamp(Math.max(start, time - overlap * 1000))}/${until === end ? to : stamp(until)}`,
    });
  }
  return parts;
}
