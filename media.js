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
  return { id, nvr, camera, kinds, primary, months: months.sort() };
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
  return [...matches.values()].reverse().sort((a, b) => b.clock.localeCompare(a.clock));
}

export async function resolveClip(call, source, item, origin) {
  if (EVENT.exec(item.id)?.[1] !== source.nvr) throw new MediaError('Unexpected clip source.');
  const media = await call({ type: 'media_source/resolve_media', media_content_id: item.id });
  const url = new URL(media.url, origin);
  const base = `/api/unifiprotect/video/${source.nvr}/${source.camera}/`;
  if (media.mime_type !== 'video/mp4' || url.origin !== origin || url.username || url.password ||
      !url.pathname.startsWith(base) || !/^[0-9T:+.-]+\/[0-9T:+.-]+$/.test(url.pathname.slice(base.length))) {
    throw new MediaError('The recording does not match this camera.');
  }
  return url.pathname;
}

// The Protect proxy supports time windows, not byte ranges. Keep every request inside the resolved clip.
export function clipParts(path) {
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
      path: `${base}${time === start ? from : stamp(time)}/${until === end ? to : stamp(until)}`,
    });
  }
  return parts;
}
