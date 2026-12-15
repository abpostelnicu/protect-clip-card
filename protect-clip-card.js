import { archive, cameras, clipParts, clips, days, downloadRecording, MediaError, resolveClip } from './media.js';

const template = document.createElement('template');
template.innerHTML = `
  <style>
    :host { display:block; min-width:0; color:var(--primary-text-color); font-family:system-ui,sans-serif }
    * { box-sizing:border-box }
    [hidden] { display:none !important }
    .card { max-width:760px; margin:auto; padding-bottom:8px; font-variant-numeric:tabular-nums }
    button, input { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation }
    button { min-width:44px; min-height:44px; border:0; padding:0; background:none; font-weight:600;
      display:inline-flex; justify-content:center; align-items:center; gap:6px; border-radius:22px }
    button:disabled { opacity:.5; cursor:default }
    button:active:not(:disabled) { opacity:.68; transform:scale(.97) }
    button:focus-visible, .date:focus-within { outline:3px solid var(--primary-color); outline-offset:1px }
    ha-icon { --mdc-icon-size:21px; flex-shrink:0 }
    .frame { position:relative; overflow:hidden; isolation:isolate; width:100%; aspect-ratio:16/9;
      border-radius:var(--ha-card-border-radius,22px); background:#101219; color:white }
    .frame:is(:fullscreen,[popover]) { width:100%; height:100%; border-radius:0; background:black }
    .frame[popover] { position:fixed; inset:0; margin:0; padding:0; border:0; height:100dvh; overscroll-behavior:contain }
    .frame:is(:fullscreen,[popover]) :is(.top,.transport) {
      margin-left:var(--safe-area-inset-left,env(safe-area-inset-left,0px));
      margin-right:var(--safe-area-inset-right,env(safe-area-inset-right,0px));
    }
    .frame:is(:fullscreen,[popover]) .top { margin-top:var(--safe-area-inset-top,env(safe-area-inset-top,0px)) }
    .frame:is(:fullscreen,[popover]) .transport { margin-bottom:var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)) }
    .media, video, ha-camera-stream { width:100%; height:100%; display:block; object-fit:contain }
    .media video { position:absolute; inset:0 }
    .media video[aria-hidden] { opacity:0; pointer-events:none }
    .top, .datebar, .transport, .pill, .date, .notice { display:flex; align-items:center }
    .top { position:absolute; inset:4px 6px auto 12px; pointer-events:none }
    .top button { pointer-events:auto }
    #download { margin-inline:auto 0; font-size:.8rem; flex-shrink:0; max-width:36% }
    #download span { padding:6px 9px; line-height:1.2; border-radius:20px; background:#0d121ddd;
      box-shadow:inset 0 0 0 1px #ffffff36; color:white }
    #download span:empty { display:none }
    #download:disabled { opacity:1 }
    .sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
    .top ha-icon, .pill, .transport, .notice { background:rgba(13,18,29,.74);
      -webkit-backdrop-filter:blur(16px) saturate(145%); backdrop-filter:blur(16px) saturate(145%);
      box-shadow:inset 0 0 0 1px #ffffff36; border-radius:24px }
    .top ha-icon { padding:7px; --mdc-icon-size:18px }
    .pill { min-height:29px; min-width:0; margin-right:auto; padding:3px 11px; gap:6px; font-size:.8rem;
      font-weight:650; letter-spacing:.02em }
    .pill.live::before, #live::before { content:""; height:8px; width:8px; background:#ff514d; border-radius:50% }
    .notice { position:absolute; inset:50% auto auto 50%; transform:translate(-50%,-50%); padding:0 16px;
      max-width:95%; min-height:44px; width:max-content; gap:10px; font-size:.9rem }
    .transport { position:absolute; inset:auto 10px 9px; padding-right:14px; gap:7px; font-size:.79rem }
    #seek { flex:1; min-width:0; height:44px; margin:0; accent-color:white }
    .datebar { margin:9px 2px 0; gap:4px; font-weight:625 }
    .date { position:relative; min-height:44px; border-radius:20px; font-size:1.08rem; letter-spacing:-.02em;
      gap:6px; margin-right:auto; padding:0 5px }
    .date input { position:absolute; inset:0; width:100%; height:100%; opacity:0 }
    .date input::-webkit-calendar-picker-indicator { position:absolute; inset:0; width:100%; height:100% }
    #live { font-size:.87rem; padding:0 15px; background:var(--primary-text-color); color:var(--primary-background-color) }
    .strip { display:flex; align-items:flex-start; overflow-x:auto; overscroll-behavior-inline:contain;
      gap:10px; scroll-snap-type:x proximity; scrollbar-width:none; padding:7px; scroll-padding:7px; min-height:78px }
    .strip::-webkit-scrollbar { display:none }
    .clip { position:relative; flex:0 0 clamp(88px,29%,116px); display:flex; flex-direction:column;
      scroll-snap-align:start; border-radius:12px; font-size:.84rem; font-weight:550; letter-spacing:.01em }
    .thumb { width:100%; aspect-ratio:16/9; border-radius:11px; overflow:hidden; background:#151c2a;
      display:grid; place-items:center; color:white }
    .thumb > * { grid-area:1/1; width:100%; height:100%; object-fit:cover }
    .thumb ha-icon { height:auto }
    .day { position:absolute; top:4px; left:4px; padding:2px 6px; border-radius:9px; background:#111b; color:white;
      font-size:.7rem; font-weight:600 }
    .clip[aria-pressed=true] { font-weight:700 }
    .clip[aria-pressed=true] .thumb { outline:3px solid var(--primary-color); outline-offset:2px }
    .clip[aria-pressed=true]::after { content:""; width:18px; height:3px; background:currentColor;
      position:absolute; bottom:-6px; border-radius:3px }
    .older { margin:auto 4px; flex-shrink:0; padding:4px 10px; font-size:.88rem }
    .message { margin:auto 0; min-width:50%; font-size:.93rem }
    .message button { padding:0 9px; color:var(--primary-color) }
    @media (hover:none) and (pointer:coarse) { .step { display:none } }
    @media (max-width:767px) and (orientation:portrait) {
      .card {
        display:flex; flex-direction:column;
        /* The app header and the floating navigation use HA's insets, which can differ from Safari's. */
        --section-gap:var(--ha-view-sections-row-gap,24px);
        min-height:calc(100svh - var(--header-height,56px) - 2 * var(--section-gap) - 80px
          - var(--safe-area-inset-top,env(safe-area-inset-top,0px))
          - var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));
      }
      .frame { margin-block:auto; flex-shrink:0 }
    }
    @media (orientation:landscape) and (max-height:500px) {
      .frame:not(:fullscreen,[popover]) { max-height:calc(100dvh - 222px); margin:auto; width:auto; min-height:135px }
      .datebar { margin-top:0 }
      .clip { flex-basis:88px }
    }
    @media (prefers-reduced-motion:reduce) { button:active:not(:disabled) { transform:none } }
    @media (prefers-contrast:more), (prefers-reduced-transparency:reduce) {
      .top ha-icon,.pill,.transport,.notice { background:#101218; box-shadow:inset 0 0 0 1px white; backdrop-filter:none }
    }
  </style>
  <div class="card">
    <div class="frame">
      <div class="media"></div>
      <div class="top">
        <span class="pill" role="status"></span>
        <button id="download" aria-label="Download recording" title="Download recording" hidden>
          <ha-icon icon="mdi:tray-arrow-down"></ha-icon><span></span>
        </button>
        <span class="sr-only" id="download-status" role="status"></span>
        <button id="audio" aria-label="Unmute"><ha-icon icon="mdi:volume-off"></ha-icon></button>
        <button id="expand" aria-label="Full screen"><ha-icon icon="mdi:fullscreen"></ha-icon></button>
      </div>
      <div class="notice" hidden><span role="status"></span><button id="retry" hidden>Retry</button><button id="replay" hidden>Replay</button></div>
      <div class="transport" hidden>
        <button id="play" aria-label="Play"><ha-icon icon="mdi:play"></ha-icon></button>
        <span id="elapsed"></span><input type="range" min="0" step="0.1" id="seek" aria-label="Seek recording">
        <span id="duration"></span>
      </div>
    </div>
    <div class="datebar">
      <label class="date"><ha-icon icon="mdi:calendar-month-outline"></ha-icon>
        <span id="dateLabel">Today</span><ha-icon icon="mdi:chevron-down"></ha-icon>
        <input id="date" type="date" aria-label="Recording date" disabled>
      </label>
      <button id="live" hidden>Go Live</button>
      <button id="newer" class="step" aria-label="Newer clips"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
      <button id="older" class="step" aria-label="Older clips"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
    </div>
    <div class="strip" role="group" aria-label="Recordings, newest first"></div>
  </div>`;

function dateLabel(day, today) {
  return day === today ? 'Today' : new Date(day).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric', timeZone: 'UTC',
  });
}

function elapsed(time) {
  return `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
}

function buttonLabel(button, label, icon) {
  if (button.getAttribute('aria-label') === label) return;
  button.setAttribute('aria-label', label);
  button.querySelector('ha-icon').setAttribute('icon', `mdi:${icon}`);
}

async function videoBlob(response, progress) {
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'video/mp4') {
    throw new Error('Unavailable clip');
  }
  const length = Number(response.headers.get('content-length'));
  if (!length || !response.body?.pipeThrough || !window.TransformStream) return response.blob();
  let bytes = 0;
  let percent = -1;
  const stream = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      const now = Math.min(100, Math.floor(100 * bytes / length));
      if (now !== percent) progress(now);
      percent = now;
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream, { headers: { 'Content-Type': 'video/mp4' } }).blob();
}

function releasePart(buffer) {
  if (!buffer) return;
  buffer.controller.abort();
  if (!buffer.url) return;
  buffer.video.pause();
  buffer.video.remove();
  buffer.video.removeAttribute('src');
  buffer.video.load();
  URL.revokeObjectURL(buffer.url);
}

// Verify the actual export, not one of the playing six-second buffers.
async function checkRecording({ file, seconds }, signal) {
  signal.throwIfAborted();
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
      timeout.addEventListener('abort', () => reject(timeout.reason), { once: true });
      video.onloadedmetadata = () => {
        if (video.videoWidth && Number.isFinite(video.duration) && video.duration > 0 && video.duration + 1 >= seconds) {
          resolve();
        } else reject(new MediaError('Incomplete recording.'));
      };
      video.onerror = () => reject(new MediaError('Cannot open recording.'));
      video.muted = video.playsInline = true;
      video.preload = 'metadata';
      video.src = url;
    });
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function releaseExport(prepared) {
  try {
    await prepared?.release();
  } catch (error) {
    if (error.name !== 'NotFoundError') console.warn('Could not remove a temporary recording from browser storage.');
  }
}

function browserDownload(prepared) {
  const link = document.createElement('a');
  if (!('download' in link)) throw new MediaError('Downloads unsupported.');
  link.href = URL.createObjectURL(prepared.file);
  link.download = prepared.file.name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // A WebView's native download manager may open the file after the click returns.
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
      releaseExport(prepared);
    }, 30000);
  }
}

class ProtectClipCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).append(template.content.cloneNode(true));
    this.find = (sel) => this.shadowRoot.querySelector(sel);
    this.frame = this.find('.frame');
    this.strip = this.find('.strip');
    this.date = this.find('#date');
    this.call = (msg) => this._hass.callWS(msg);
    this.visible = false;
    this.active = false;
    this.muted = true;
    this.scan = 0;
    this.selection = 0;
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.sync();
    });
    this.thumbs = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting && this.active && this.strip.contains(target)) {
          this.thumbs.unobserve(target);
          this.loadThumbnail(target);
        }
      }
    }, { root: this.strip, rootMargin: '0px 110px' });
    this.sync = this.sync.bind(this);
    this.find('#audio').onclick = () => this.sound(!this.muted);
    this.download = this.find('#download');
    this.download.onclick = (event) => {
      if (event.detail > 1 && this.transfer && !this.transfer.method) return;
      if (this.transfer?.presenting) return;
      if (this.transfer?.method) this.saveRecording(this.transfer);
      else if (this.transfer) this.cancelDownload();
      else if (this.selected) this.startDownload();
    };
    this.find('#expand').onclick = () => this.expand();
    this.frame.addEventListener('fullscreenchange', () => this.updateExpandButton());
    this.frame.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.frame.hasAttribute('popover')) {
        event.preventDefault();
        event.stopPropagation();
        this.closeClipOverlay();
      }
    });
    this.find('#live').onclick = () => this.showLive();
    this.find('#retry').onclick = () => this.selected ? this.playClip(this.selected, this.position || 0) : this.showLive();
    this.find('#replay').onclick = () => this.play();
    this.find('#play').onclick = () => {
      if (this.video) this.video.paused ? this.play() : this.video.pause();
    };
    this.find('#seek').oninput = (e) => {
      this.seeking = true;
      this.find('#elapsed').textContent = elapsed(e.target.valueAsNumber);
    };
    this.find('#seek').onchange = (e) => this.seek(e.target.valueAsNumber);
    this.date.onchange = () => {
      if (this.date.value && this.date.validity.valid) this.openDay(this.date.value);
    };
    this.find('#newer').onclick = () => this.strip.scrollBy(-this.strip.clientWidth * .8, 0);
    this.find('#older').onclick = () => this.strip.scrollBy(this.strip.clientWidth * .8, 0);
    this.strip.onscroll = () => this.loadOlderOnScroll();
    this.strip.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'ArrowLeft' ? e.target.previousElementSibling : e.target.nextElementSibling;
      next?.focus();
    };
  }

  setConfig(config) {
    if (!/^camera\.\w+$/.test(config?.camera_entity)) throw new Error('A camera_entity is required.');
    if (config.camera_entity === this.entity) return;
    this.stop();
    this.entity = config.camera_entity;
    this.sync();
  }

  set hass(value) {
    this._hass = value;
    this.sync();
    if (this.stream) this.stream.stateObj = value.states[this.entity];
  }

  connectedCallback() {
    this.visibility.observe(this);
    document.addEventListener('visibilitychange', this.sync);
  }

  disconnectedCallback() {
    this.visibility.disconnect();
    this.visible = false;
    document.removeEventListener('visibilitychange', this.sync);
    this.stop();
  }

  sync() {
    // The iOS share sheet can temporarily hide the app. Don't tear down the player or its File.
    if (this.transfer?.presenting && this.isConnected && (document.hidden || !this.visible)) return;
    if (!this.visible || document.hidden || !this.isConnected || !this._hass || !this.entity) {
      if (this.active) this.stop();
      return;
    }
    if (!this._hass.states[this.entity]) {
      if (this.active) this.stop();
      this.notice('Camera unavailable.');
      return;
    }
    if (this.active) return;
    this.active = true;
    this.muted = true;
    this.showLive();
    this.openDay();
    this.refresh = setInterval(() => {
      // Do not move the filmstrip while someone is playing a clip or looking back.
      if (!this.loading && !this.selected && !this.strip.scrollLeft && this.date.value === this.date.max &&
          !this.shadowRoot.activeElement && this.lastDay === this.date.max) this.openDay();
    }, 60000);
  }

  stop() {
    this.active = false;
    clearInterval(this.refresh);
    this.resetStrip();
    this.clearPlayer();
    this.date.disabled = true;
    this.source = null;
    this.find('.pill').textContent = '';
  }

  clearPlayer(clip = null) {
    this.selection++;
    if (!clip || clip.id !== this.selected?.id) this.cancelDownload();
    this.download.hidden = !clip;
    if (!clip) this.closeClipOverlay();
    releasePart(this.current);
    releasePart(this.next);
    this.current = this.next = this.video = null;
    this.seeking = false;
    this.position = 0;
    this.parts = null;
    this.selected = clip;
    this.stream = null;
    this.find('.media').replaceChildren();
    this.find('.transport').hidden = true;
    this.find('#live').hidden = !clip;
    this.find('.pill').classList.remove('live');
    this.find('#audio').disabled = true;
    this.notice();
    for (const button of this.strip.querySelectorAll('.clip')) {
      button.setAttribute('aria-pressed', String(button.clip.id === clip?.id));
    }
  }

  notice(message = '', retry = false, replay = false) {
    this.find('.notice').hidden = !message && !replay;
    this.find('.notice span').textContent = message;
    this.find('#retry').hidden = !retry;
    this.find('#replay').hidden = !replay;
  }

  downloadLabel(text = '', label = 'Download recording', disabled = false) {
    this.download.querySelector('ha-icon').hidden = Boolean(text);
    this.download.querySelector('span').textContent = text;
    this.download.title = label;
    this.download.setAttribute('aria-label', label);
    this.download.disabled = disabled;
    const status = this.find('#download-status');
    if (!text.endsWith('%') || text.endsWith(' 0%')) status.textContent = text ? label : '';
  }

  cancelDownload() {
    const job = this.transfer;
    this.transfer = null;
    if (job) {
      clearTimeout(job.expiry);
      job.controller.abort();
      if (!job.presenting) releaseExport(job.prepared);
    }
    this.downloadLabel();
  }

  async startDownload() {
    // `selection` changes at every playback handoff. Only a new event should cancel an export.
    const job = this.transfer = { controller: new AbortController() };
    const { signal } = job.controller;
    let percent = -1;
    this.downloadLabel('Cancel', 'Cancel download');
    try {
      const result = await downloadRecording(this._hass, this.source, this.selected, location.origin, signal, (fraction) => {
        const value = Math.min(99, Math.floor(100 * fraction));
        if (job !== this.transfer || value === percent) return;
        percent = value;
        this.downloadLabel(`Cancel ${value}%`, `Cancel download · ${value}%`);
      });
      if (job !== this.transfer) return releaseExport(result);
      job.prepared = result;
      await checkRecording(result, signal);
      if (job !== this.transfer) return;
      const touch = matchMedia('(any-pointer: coarse)').matches;
      if (touch && navigator.share && navigator.canShare?.({ files: [result.file] })) job.method = 'share';
      else if (result.disk && window.showSaveFilePicker) job.method = 'picker';
      else job.method = 'download';
      if (touch || job.method === 'picker') this.offerRecording(job);
      else await this.saveRecording(job);
    } catch (error) {
      if (job !== this.transfer) return;
      this.cancelDownload();
      if (error.name === 'QuotaExceededError') this.downloadLabel('Storage full', 'Not enough storage. Retry download');
      else if (error.code === 'unauthorized' || error.message === 'Access denied.') this.downloadLabel('No access', 'Download access denied', true);
      else if (error.code === 'resolve_media_failed' || error.message === 'Recording expired or unavailable.') {
        this.downloadLabel('Unavailable', 'Recording expired or unavailable', true);
      } else if (error.message === 'File too large for this browser.') {
        this.downloadLabel('Too large', 'File too large for this browser. Try a desktop browser.', true);
      } else this.downloadLabel('Retry', 'Download failed. Retry download');
    }
  }

  offerRecording(job) {
    const title = job.method === 'share' ? 'Save or Share' : 'Save File';
    this.downloadLabel(title, title);
    job.expiry = setTimeout(() => {
      if (this.transfer === job) this.cancelDownload();
    }, 5 * 60 * 1000);
  }

  async saveRecording(job) {
    clearTimeout(job.expiry);
    job.presenting = true;
    this.downloadLabel('Saving…', 'Saving recording', true);
    const { file } = job.prepared;
    try {
      // Both native dialogs must run directly from the user's tap, not after an asynchronous download.
      if (job.method === 'share') {
        await navigator.share({ files: [file] });
      } else if (job.method === 'picker') {
        const destination = await window.showSaveFilePicker({
          suggestedName: file.name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
        });
        job.controller.signal.throwIfAborted();
        await file.stream().pipeTo(await destination.createWritable(), { signal: job.controller.signal });
      } else {
        browserDownload(job.prepared);
        job.prepared = null;
      }
    } catch (error) {
      if (this.transfer !== job) return;
      if (error.name !== 'AbortError' && job.method === 'download') {
        this.downloadLabel('Retry', 'Could not start download. Retry');
        return;
      }
      // A declined share isn't an instruction to download. Offer an explicit fallback on other errors.
      job.presenting = false;
      if (error.name !== 'AbortError') job.method = 'download';
      this.offerRecording(job);
      return;
    } finally {
      if (job.presenting) {
        await releaseExport(job.prepared);
        if (this.transfer === job) this.transfer = null;
      }
    }
    if (!job.controller.signal.aborted) this.downloadLabel();
  }

  sound(muted) {
    this.muted = muted;
    if (this.stream) this.stream.muted = muted;
    const video = this.video || this.stream?.videoElement;
    if (video) video.muted = muted;
    buttonLabel(this.find('#audio'), muted ? 'Unmute' : 'Mute', muted ? 'volume-off' : 'volume-high');
  }

  updateExpandButton() {
    const expanded = this.frame.hasAttribute('popover') || this.shadowRoot.fullscreenElement === this.frame;
    buttonLabel(this.find('#expand'), expanded ? 'Exit full screen' : 'Full screen', expanded ? 'fullscreen-exit' : 'fullscreen');
  }

  closeClipOverlay() {
    this.frame.removeAttribute('popover');
    this.updateExpandButton();
  }

  async expand() {
    const { frame, selected } = this;
    if (frame.hasAttribute('popover')) return this.closeClipOverlay();
    if (this.shadowRoot.fullscreenElement === frame) {
      await document.exitFullscreen().catch(() => this.notice('Could not exit full screen.'));
      return;
    }
    if (document.fullscreenEnabled && frame.requestFullscreen) {
      try {
        await frame.requestFullscreen();
        return;
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
        if (!this.isConnected || this.selected !== selected) return;
      }
    }
    // WebKit's video-only fullscreen ends when that video is removed. A clip swaps videos every six
    // seconds, so keep its existing frame in the browser's top layer, above the dashboard and tab bar.
    const live = this.stream?.videoElement;
    try {
      if (selected && frame.showPopover) {
        frame.setAttribute('popover', 'manual');
        frame.showPopover();
        this.updateExpandButton();
        this.find('#expand').focus({ preventScroll: true });
      } else if (live?.webkitEnterFullscreen) live.webkitEnterFullscreen();
      else this.notice('Full screen unavailable.');
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      this.closeClipOverlay();
      this.notice('Full screen unavailable.');
    }
  }

  async showLive() {
    this.clearPlayer();
    const version = this.selection;
    const pill = this.find('.pill');
    pill.textContent = 'Connecting…';
    try {
      // On direct navigation HA may not have loaded a picture card (and thus ha-camera-stream) yet.
      if (!customElements.get('ha-camera-stream')) {
        const helpers = await window.loadCardHelpers();
        helpers.createCardElement({ type: 'picture-entity', entity: this.entity });
        await customElements.whenDefined('ha-camera-stream');
      }
      if (version !== this.selection) return;
      const stream = this.stream = document.createElement('ha-camera-stream');
      stream.stateObj = this._hass.states[this.entity];
      stream.fitMode = 'contain';
      stream.aspectRatio = 16 / 9;
      this.sound(this.muted);
      stream.addEventListener('camera-stream-status-changed', ({ detail }) => {
        if (version !== this.selection) return;
        const failed = detail.unavailable || detail.disconnected;
        const live = !failed && !detail.connecting && detail.type;
        pill.textContent = failed ? 'Unavailable' : live ? 'LIVE' : 'Connecting…';
        pill.classList.toggle('live', Boolean(live));
        this.find('#audio').disabled = !live || !detail.hasAudio;
        this.notice(failed ? 'Live video unavailable.' : '', failed);
      });
      this.find('.media').append(stream);
    } catch {
      this.notice('Live video unavailable.', true);
    }
  }

  async playClip(clip, position = 0) {
    this.clearPlayer(clip);
    const version = this.selection;
    this.find('.pill').textContent = `${dateLabel(clip.day, this.date.max)} · ${clip.clock}`;
    this.notice('Loading clip…');
    try {
      const url = await resolveClip(this.call, this.source, clip, location.origin);
      if (version !== this.selection) return;
      this.parts = clipParts(url);
      this.showPart(position);
    } catch {
      if (version === this.selection) this.notice('Clip unavailable.', true);
    }
  }

  queuePart(part, position) {
    const buffer = { part, controller: new AbortController(), video: document.createElement('video') };
    // An upcoming window may fail while the current one is still playing. Report it at that boundary.
    buffer.ready = this.preparePart(buffer, position).then(() => {
      buffer.loaded = true;
    }, (error) => { buffer.error = error; });
    return buffer;
  }

  async preparePart(buffer, position) {
    const { part, video, controller: { signal } } = buffer;
    const response = await this._hass.fetchWithAuth(part.path, {
      signal, cache: 'no-store', redirect: 'error', mode: 'same-origin',
    });
    const blob = await videoBlob(response, (percent) => {
      if (!signal.aborted && buffer === this.current) this.notice(`Loading clip… ${percent}%`);
    });
    signal.throwIfAborted();
    video.playsInline = video.disableRemotePlayback = video.disablePictureInPicture = true;
    video.muted = true;
    video.preload = 'auto';
    // WebKit defers the first rendered frame of a detached video until the handoff.
    video.setAttribute('aria-hidden', 'true');
    this.find('.media').append(video);
    buffer.url = URL.createObjectURL(blob);
    try {
      await new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        video.onerror = () => reject(new Error('Cannot decode recording.'));
        video.onloadedmetadata = () => {
          if (!Number.isFinite(video.duration) || video.duration <= 0) {
            reject(new Error('Invalid recording duration.'));
            return;
          }
          // Protect exports from the preceding keyframe. The excess at the start overlaps the previous file.
          buffer.trim = Math.max(0, video.duration - (part.end - part.offset));
          const target = buffer.trim + position - part.offset;
          if (target > 0) video.currentTime = Math.min(target, Math.max(0, video.duration - .01));
        };
        video.onloadeddata = video.onseeked = video.oncanplay = () => {
          if (buffer.trim !== undefined && !video.seeking && video.readyState >= 2) resolve();
        };
        video.src = buffer.url;
        video.load();
      });
    } finally {
      video.onloadedmetadata = video.onloadeddata = video.onseeked = video.oncanplay = video.onerror = null;
    }
  }

  seek(seconds) {
    this.seeking = false;
    if (!this.parts) return;
    const position = Math.min(seconds, this.parts.at(-1).end - .01);
    if (this.video && position >= this.current.part.offset && position < this.current.part.end) {
      this.video.currentTime = this.current.trim + position - this.current.part.offset;
    } else this.showPart(position, this.video?.paused && !this.video.ended);
  }

  async showPart(position, paused = false) {
    const version = ++this.selection;
    const index = this.parts.findIndex((p) => p.end > position);
    const part = this.parts[index];
    const next = this.parts[index + 1];
    this.position = position;
    const advance = this.next?.part === part && position === part.offset;
    releasePart(this.current);
    if (!advance) releasePart(this.next);
    this.video = null;
    const current = this.current = advance ? this.next : this.queuePart(part, position);
    this.next = null;
    const failed = () => {
      if (version === this.selection) this.notice('Clip unavailable.', true);
    };
    if (!current.loaded) this.notice(advance ? 'Buffering…' : 'Loading clip…');
    try {
      await current.ready;
      if (version !== this.selection) return;
      if (current.error) return failed();
      if (next) {
        this.next = this.queuePart(next, next.offset);
        // Start with two decoded, correctly positioned windows, then stay one ahead.
        if (!advance && !paused) {
          this.notice('Buffering…');
          await this.next.ready;
          if (version !== this.selection) return;
        }
      }
      const video = this.video = current.video;
      this.sound(this.muted);
      const seek = this.find('#seek');
      const duration = this.parts.at(-1).end;
      const update = () => {
        if (version !== this.selection || !Number.isFinite(video.duration)) return;
        this.position = video.ended ? part.end : Math.min(part.end, part.offset + Math.max(0, video.currentTime - current.trim));
        if (!this.seeking) {
          const label = this.find('#elapsed');
          const value = elapsed(this.position);
          if (label.textContent !== value) label.textContent = value;
          seek.value = this.position;
        }
        if (video.ended && !next) buttonLabel(this.find('#play'), 'Replay', 'replay');
        else if (video.paused) buttonLabel(this.find('#play'), 'Play', 'play');
        else buttonLabel(this.find('#play'), 'Pause', 'pause');
      };
      this.find('.transport').hidden = false;
      this.find('#audio').disabled = false;
      this.find('#duration').textContent = elapsed(duration);
      seek.max = duration;
      video.onplaying = () => {
        if (version !== this.selection) return;
        this.notice();
        update();
      };
      video.ontimeupdate = video.onpause = update;
      video.onended = () => {
        if (version !== this.selection) return;
        if (next) return this.showPart(next.offset);
        this.notice('', false, true);
        update();
      };
      video.onseeking = () => {
        if (version === this.selection) this.notice();
      };
      video.onerror = failed;
      video.removeAttribute('aria-hidden');
      this.notice();
      update();
      if (!paused) this.play();
    } catch {
      failed();
    }
  }

  async play() {
    const video = this.video;
    if (video.ended) return this.showPart(0);
    try {
      await video.play();
    } catch (err) {
      if (video !== this.video || err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError') {
        this.notice();
        this.find('.transport').hidden = false;
        buttonLabel(this.find('#play'), 'Play', 'play');
      } else this.notice('Clip unavailable.', true);
    }
  }

  resetStrip() {
    this.scan++;
    this.thumbs.disconnect();
    this.requests?.abort();
    this.strip.replaceChildren();
    this.strip.scrollLeft = 0;
    this.shown = new Set();
    this.lastDay = null;
    this.loading = false;
  }

  async openDay(day) {
    this.resetStrip();
    const scan = this.scan;
    this.requests = new AbortController();
    this.loading = true;
    this.message('Loading recordings…');
    try {
      if (!day || !this.source) {
        const source = await archive(this.call, await cameras(this.call), this.entity);
        if (scan !== this.scan) return;
        if (!source.months.length) throw new Error('No archive');
        const first = (await days(this.call, source, source.months[0]))[0];
        const last = (await days(this.call, source, source.months.at(-1))).at(-1);
        if (scan !== this.scan) return;
        if (!first || !last) throw new Error('Unknown archive bounds');
        this.source = source;
        this.date.min = first;
        this.date.max = last;
        this.date.disabled = false;
      }
      this.date.value = day || this.date.max;
      this.find('#dateLabel').textContent = dateLabel(this.date.value, this.date.max);
      await this.appendDay(this.date.value);
    } catch {
      if (scan === this.scan) {
        this.loading = false;
        this.message('Recordings unavailable.', () => this.openDay(day));
      }
    }
  }

  message(text, retry) {
    const message = document.createElement('div');
    message.className = 'message';
    message.setAttribute('role', 'status');
    message.textContent = text;
    if (retry) {
      const button = document.createElement('button');
      button.textContent = 'Retry';
      button.onclick = retry;
      message.append(button);
    }
    this.strip.replaceChildren(message);
  }

  async appendDay(day) {
    const scan = this.scan;
    this.loading = true;
    const tail = this.find('.older');
    if (tail) {
      tail.disabled = true;
      tail.textContent = 'Loading…';
    }
    try {
      const items = await clips(this.call, this.source, day);
      if (scan !== this.scan) return;
      tail?.remove();
      this.find('.message')?.remove();
      if (!items.length && !this.lastDay) this.message('No recordings for this day.');
      const fragment = document.createDocumentFragment();
      for (const item of items) {
        if (this.shown.has(item.id)) continue;
        this.shown.add(item.id);
        const button = document.createElement('button');
        button.className = 'clip';
        button.clip = item;
        button.setAttribute('aria-label', `Play ${dateLabel(day, this.date.max)} ${item.clock}`);
        button.setAttribute('aria-pressed', String(item.id === this.selected?.id));
        button.innerHTML = '<span class="thumb"><ha-icon icon="mdi:play"></ha-icon></span>';
        button.append(item.clock);
        if (day !== this.date.value) {
          const badge = document.createElement('span');
          badge.className = 'day';
          badge.textContent = dateLabel(day, this.date.max);
          button.append(badge);
        }
        button.onclick = () => this.playClip(item);
        fragment.append(button);
        this.thumbs.observe(button);
      }
      this.lastDay = day;
      if (day > this.date.min) {
        const older = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
        const next = document.createElement('button');
        next.className = 'older';
        next.textContent = `Older · ${dateLabel(older, this.date.max)}`;
        next.onclick = () => this.appendDay(older);
        fragment.append(next);
      }
      this.strip.append(fragment);
    } catch (err) {
      if (scan !== this.scan) return;
      if (!tail) throw err;
      tail.disabled = false;
      tail.classList.add('retry');
      tail.textContent = 'Older clips unavailable. Retry';
    } finally {
      if (scan === this.scan) this.loading = false;
    }
  }

  loadOlderOnScroll() {
    const { scrollLeft, scrollWidth, clientWidth } = this.strip;
    if (!this.loading && scrollLeft > 0 && scrollWidth - scrollLeft - clientWidth < 50) {
      this.find('.older:not(.retry)')?.click();
    }
  }

  async loadThumbnail(button) {
    const { signal } = this.requests;
    try {
      const response = await this._hass.fetchWithAuth(button.clip.thumbnail, { signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Missing image');
      const blob = await response.blob();
      if (signal.aborted || blob.type !== 'image/jpeg') return;
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.alt = '';
      img.src = url;
      try {
        await img.decode();
        if (!signal.aborted) button.querySelector('.thumb').replaceChildren(img);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      // A missing JPEG must not make a playable video inaccessible.
      if (!signal.aborted) button.title = 'Preview unavailable. Play recording.';
    }
  }
}

if (!customElements.get('protect-clip-card')) customElements.define('protect-clip-card', ProtectClipCard);
