// The page a phone opens to control playback. It is served by the app itself
// (remoteControl.ts), so it must be self-contained: no build step, no external
// files (the page's CSP allows nothing else). It talks to the app over a
// WebSocket on the same host and port.
//
// It follows the desktop app: the same dark colours as its theme tokens and
// the same icons (lucide, ISC licence), drawn as inline SVG.

// Inner SVG markup of each lucide icon used (24×24, stroked).
const ICONS: Record<string, string> = {
  play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>',
  pause:
    '<rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/>',
  previous:
    '<path d="M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z"/><path d="M3 20V4"/>',
  next:
    '<path d="M21 4v16"/><path d="M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z"/>',
  shuffle:
    '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/>',
  repeat:
    '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  repeatOne:
    '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10h1v4"/>',
  heart:
    '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>',
  volume:
    '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
};

function svg(name: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

export const REMOTE_CONTROL_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0a0a0a">
<title>Waves remote</title>
<style>
  :root {
    color-scheme: dark;
    --background: #0a0a0a; --foreground: #fafafa; --muted: #262626; --muted-foreground: #a1a1a1;
    --card: #171717; --border: #262626; --rest: rgba(161, 161, 161, 0.3);
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body { margin: 0; min-height: 100dvh; background: var(--background); color: var(--foreground);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow-x: hidden; }
  #backdrop { position: fixed; inset: 0; background-size: cover; background-position: center;
    filter: blur(48px); opacity: 0.2; transform: scale(1.1); pointer-events: none; }
  main { position: relative; display: flex; flex-direction: column; align-items: center; gap: 18px;
    padding: max(20px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom));
    max-width: 460px; margin: 0 auto; }
  header { width: 100%; display: flex; align-items: center; justify-content: space-between;
    font-size: 0.8rem; color: var(--muted-foreground); }
  header strong { color: var(--foreground); font-weight: 600; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #737373; margin-right: 6px; }
  .dot.on { background: #22c55e; }
  #art { width: min(78vw, 340px); aspect-ratio: 1; border-radius: 14px; background: var(--card);
    object-fit: cover; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
  .track { width: 100%; display: flex; align-items: flex-start; gap: 12px; }
  .track-text { flex: 1; min-width: 0; }
  #title { margin: 0; font-size: 1.3rem; font-weight: 700; line-height: 1.25; }
  #artist { margin: 4px 0 0; font-size: 0.95rem; }
  #album { margin: 2px 0 0; font-size: 0.85rem; color: var(--muted-foreground); }
  .badge { display: inline-flex; align-items: center; height: 16px; padding: 0 4px; margin-left: 6px;
    border-radius: 3px; background: rgba(161,161,161,0.25); color: var(--muted-foreground);
    font-size: 0.6rem; font-weight: 700; vertical-align: middle; }
  .row { display: flex; align-items: center; gap: 12px; width: 100%; }
  .time { font-variant-numeric: tabular-nums; font-size: 0.75rem; color: var(--muted-foreground); width: 3em; }
  .time.end { text-align: right; }
  input[type=range] { -webkit-appearance: none; appearance: none; flex: 1; height: 4px; border-radius: 9999px;
    background: linear-gradient(to right, var(--foreground) var(--fill, 0%), var(--rest) var(--fill, 0%));
    margin: 14px 0; }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px;
    border-radius: 50%; background: var(--foreground); border: 0; }
  input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border-radius: 50%; background: var(--foreground); border: 0; }
  button { border: 0; background: none; color: var(--foreground); cursor: pointer; display: inline-flex;
    align-items: center; justify-content: center; border-radius: 50%; position: relative; }
  button:active { background: var(--muted); }
  .controls { justify-content: space-between; padding: 0 4px; }
  .controls button { width: 52px; height: 52px; }
  .toggle { color: var(--muted-foreground); }
  .toggle.active { color: var(--foreground); background: rgba(250,250,250,0.15); }
  #play { width: 68px; height: 68px; background: var(--foreground); color: var(--background); }
  #play:active { background: #d4d4d4; }
  #like { width: 44px; height: 44px; color: var(--muted-foreground); flex-shrink: 0; }
  #like.active { color: var(--foreground); }
  #like.active svg { fill: currentColor; }
  .mark { position: absolute; right: 4px; bottom: 6px; border-radius: 9999px; background: var(--foreground);
    color: var(--background); padding: 0 4px; font-size: 0.55rem; font-weight: 700; line-height: 12px; }
  .volume-icon { color: var(--muted-foreground); display: inline-flex; }
  section { width: 100%; border: 1px solid var(--border); border-radius: 12px; background: rgba(23,23,23,0.7); padding: 14px 16px; }
  section h2 { margin: 0 0 6px; font-size: 0.7rem; font-weight: 600; letter-spacing: 0.06em;
    text-transform: uppercase; color: var(--muted-foreground); }
  section h2:not(:first-child) { margin-top: 14px; }
  section p { margin: 0; font-size: 0.9rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { border: 1px solid var(--border); border-radius: 9999px; padding: 3px 10px; font-size: 0.8rem; }
  dl { display: grid; grid-template-columns: minmax(0, 7.5rem) minmax(0, 1fr); gap: 4px 12px; margin: 0; font-size: 0.85rem; }
  dt { color: var(--muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  dd { margin: 0; }
  .empty { color: var(--muted-foreground); grid-column: 1 / -1; }
</style>
</head>
<body>
<div id="backdrop"></div>
<main>
  <header><span><strong>Waves</strong> remote</span><span><span class="dot" id="dot"></span><span id="status">Connecting…</span></span></header>
  <img id="art" alt="">
  <div class="track">
    <div class="track-text">
      <p id="title">Nothing playing</p>
      <p id="artist"></p>
      <p id="album"></p>
    </div>
    <button id="like" aria-label="Add to library" aria-pressed="false">${svg("heart", 24)}</button>
  </div>
  <div class="row">
    <span class="time" id="position">0:00</span>
    <input id="seek" type="range" min="0" max="1" step="1" value="0" aria-label="Seek">
    <span class="time end" id="duration">0:00</span>
  </div>
  <div class="row controls">
    <button id="shuffle" class="toggle" aria-label="Shuffle" aria-pressed="false">${svg("shuffle", 22)}</button>
    <button id="previous" aria-label="Previous">${svg("previous", 26)}</button>
    <button id="play" aria-label="Play">${svg("play", 28)}</button>
    <button id="next" aria-label="Next">${svg("next", 26)}</button>
    <button id="repeat" class="toggle" aria-label="Repeat is off">${svg("repeat", 22)}</button>
  </div>
  <div class="row">
    <span class="volume-icon">${svg("volume", 20)}</span>
    <input id="volume" type="range" min="0" max="100" step="1" value="0" aria-label="Volume">
  </div>
  <section id="details" hidden>
    <h2>Your listening</h2>
    <p id="plays"></p>
    <h2>In your playlists</h2>
    <div id="playlists" class="chips"></div>
    <h2>Credits</h2>
    <dl id="credits"></dl>
  </section>
</main>
<template id="icon-play">${svg("play", 28)}</template>
<template id="icon-pause">${svg("pause", 28)}</template>
<template id="icon-repeat">${svg("repeat", 22)}</template>
<template id="icon-repeat-one">${svg("repeatOne", 22)}</template>
<script>
(() => {
  const token = new URLSearchParams(location.search).get("token") || "";
  const element = (id) => document.getElementById(id);
  const iconFrom = (id) => element(id).innerHTML;
  const format = (seconds) => {
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  };
  const REPEAT_LABELS = { off: "Repeat is off", "one-once": "Repeat this track once", one: "Repeat this track", all: "Repeat the queue" };
  let socket = null;
  let state = null;
  let receivedAt = 0;
  let shownRepeat = null;
  let shownPlaying = null;
  // While a slider is being dragged the incoming state must not move it.
  let isSeeking = false;
  let isSettingVolume = false;

  const send = (type, value) => {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value === undefined ? { type } : { type, value }));
  };
  const setFill = (input) => {
    const max = Number(input.max) || 1;
    input.style.setProperty("--fill", Math.min(100, (Number(input.value) / max) * 100) + "%");
  };
  const currentPosition = () => {
    if (!state) return 0;
    const elapsed = state.isPlaying ? (Date.now() - receivedAt) / 1000 : 0;
    return Math.min(state.durationSeconds || Infinity, state.positionSeconds + elapsed);
  };
  const setText = (id, text) => { element(id).textContent = text; };
  const renderDetails = () => {
    const details = element("details");
    details.hidden = !state.trackId;
    if (!state.trackId) return;
    const plays = state.playCount === null ? "…" : state.playCount + (state.playCount === 1 ? " play" : " plays");
    setText("plays", plays + (state.isLiked ? " · In your liked songs" : ""));
    const playlists = element("playlists");
    playlists.replaceChildren(...(state.playlists.length > 0
      ? state.playlists.map((name) => { const chip = document.createElement("span"); chip.className = "chip"; chip.textContent = name; return chip; })
      : [Object.assign(document.createElement("p"), { className: "empty", textContent: "Not in your playlists (or the local library copy is off)." })]));
    const credits = element("credits");
    credits.replaceChildren(...(state.credits.length > 0
      ? state.credits.flatMap((credit) => [
          Object.assign(document.createElement("dt"), { textContent: credit.role }),
          Object.assign(document.createElement("dd"), { textContent: credit.names.join(", ") }),
        ])
      : [Object.assign(document.createElement("dd"), { className: "empty", textContent: "TIDAL has no credits for this track." })]));
  };
  const render = () => {
    if (!state) return;
    setText("title", state.title || "Nothing playing");
    if (state.isExplicit) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "E";
      element("title").append(badge);
    }
    setText("artist", state.artist || "");
    setText("album", state.album || "");
    const art = element("art");
    if (state.artworkUrl && art.src !== state.artworkUrl) {
      art.src = state.artworkUrl;
      element("backdrop").style.backgroundImage = 'url("' + state.artworkUrl.replace(/"/g, "") + '")';
    }
    if (!state.artworkUrl) { art.removeAttribute("src"); element("backdrop").style.backgroundImage = ""; }
    if (shownPlaying !== state.isPlaying) {
      shownPlaying = state.isPlaying;
      element("play").innerHTML = iconFrom(state.isPlaying ? "icon-pause" : "icon-play");
      element("play").setAttribute("aria-label", state.isPlaying ? "Pause" : "Play");
    }
    element("shuffle").classList.toggle("active", state.shuffleEnabled);
    element("shuffle").setAttribute("aria-pressed", String(state.shuffleEnabled));
    if (shownRepeat !== state.repeatMode) {
      shownRepeat = state.repeatMode;
      const repeat = element("repeat");
      const repeatsOne = state.repeatMode === "one" || state.repeatMode === "one-once";
      repeat.innerHTML = iconFrom(repeatsOne ? "icon-repeat-one" : "icon-repeat")
        + (state.repeatMode === "one-once" ? '<span class="mark">1×</span>' : state.repeatMode === "one" ? '<span class="mark">∞</span>' : "");
      repeat.classList.toggle("active", state.repeatMode !== "off");
      repeat.setAttribute("aria-label", REPEAT_LABELS[state.repeatMode] || "Repeat");
    }
    const like = element("like");
    like.classList.toggle("active", state.isLiked);
    like.setAttribute("aria-pressed", String(state.isLiked));
    like.setAttribute("aria-label", state.isLiked ? "Remove from library" : "Add to library");
    like.disabled = !state.trackId;
    element("seek").max = String(Math.max(1, Math.floor(state.durationSeconds)));
    setText("duration", format(state.durationSeconds));
    if (!isSettingVolume) { element("volume").value = String(state.volume); setFill(element("volume")); }
    renderDetails();
  };
  const tick = () => {
    if (state && !isSeeking) {
      element("seek").value = String(Math.floor(currentPosition()));
      setFill(element("seek"));
      setText("position", format(currentPosition()));
    }
  };
  const setConnected = (isConnected, text) => {
    element("dot").classList.toggle("on", isConnected);
    setText("status", text);
  };
  const connect = () => {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(protocol + "//" + location.host + "/ws?token=" + encodeURIComponent(token));
    socket.onopen = () => setConnected(true, "Connected");
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type !== "state_sync") return;
      state = message.state;
      receivedAt = Date.now();
      render();
      tick();
    };
    socket.onclose = () => {
      setConnected(false, "Reconnecting…");
      setTimeout(connect, 2000);
    };
  };

  element("play").onclick = () => send(state && state.isPlaying ? "pause" : "play");
  element("next").onclick = () => send("next");
  element("previous").onclick = () => send("previous");
  element("shuffle").onclick = () => send("toggle_shuffle");
  element("repeat").onclick = () => send("cycle_repeat");
  element("like").onclick = () => { if (state && state.trackId) send("set_like", !state.isLiked); };
  element("seek").oninput = () => { isSeeking = true; setFill(element("seek")); setText("position", format(Number(element("seek").value))); };
  element("seek").onchange = () => { send("seek", Number(element("seek").value)); isSeeking = false; };
  element("volume").oninput = () => { isSettingVolume = true; setFill(element("volume")); send("set_volume", Number(element("volume").value)); };
  element("volume").onchange = () => { isSettingVolume = false; };
  setInterval(tick, 500);
  connect();
})();
</script>
</body>
</html>
`;
