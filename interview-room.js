/* AKAZI HUB live interview room.
   The applicant and the employer meet in a video call inside the website (WebRTC: the video goes
   directly between their browsers). The employer can record the call, but only after the applicant
   agrees. The recording is encrypted in the employer's browser in 10-second pieces and stored on
   AKAZI HUB, so only those two people can watch it. */
(function () {
'use strict';

var PIECE_MS = 10000, FPS = 15, W = 960, H = 540;
var current = null;

function post(url, data) {
  return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw Object.assign(new Error(j.error || ('HTTP ' + r.status)), { status: r.status, code: j.code }); return j; }); });
}
function b64(buf) { var u8 = new Uint8Array(buf), s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function ub64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function clock(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); s %= 60; return (h ? h + ':' : '') + (h && m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
function qs(o) { return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }

function unavailable() {
  if (!window.__AKAZI_SERVER) return 'Live interviews work on the AKAZI HUB website once its database is connected. They are not available in demo mode.';
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'This browser can’t use a camera here. Open AKAZI HUB with https in Chrome, Edge, Firefox or Safari.';
  if (!window.RTCPeerConnection) return 'This browser doesn’t support video calls. Please use an up-to-date Chrome, Edge, Firefox or Safari.';
  return '';
}
function pickMime() {
  if (!window.MediaRecorder) return null;
  var list = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
  return '';
}
function waitIce(pc, ms) {
  return new Promise(function (res) {
    if (pc.iceGatheringState === 'complete') return res();
    var t = setTimeout(done, ms);
    function done() { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', chk); res(); }
    function chk() { if (pc.iceGatheringState === 'complete') done(); }
    pc.addEventListener('icegatheringstatechange', chk);
  });
}

var CSS = '.akroom{position:fixed;inset:0;z-index:95;background:#0b1510;color:#fff;display:grid;grid-template-rows:auto minmax(0,1fr) auto;font:15px/1.45 Inter,system-ui,sans-serif}' +
  '.akr-top{display:flex;gap:10px 14px;align-items:center;padding:10px 16px;flex-wrap:wrap;border-bottom:1px solid #1f3a2b}.akr-title{font-weight:800;font-size:16px}.akr-status{font-size:13px;color:#b9d6c4}.akr-time{margin-left:auto;font-variant-numeric:tabular-nums;color:#fad201;font-weight:700}' +
  '.akr-rec{background:#d1242f;color:#fff;border-radius:99px;padding:2px 10px;font-weight:800;font-size:12px;letter-spacing:.04em;animation:akrb 1.4s infinite}@keyframes akrb{50%{opacity:.55}}@media(prefers-reduced-motion:reduce){.akr-rec{animation:none}}' +
  '.akr-stage{position:relative;min-height:0;display:grid;padding:12px}.akr-remote{width:100%;height:100%;object-fit:contain;background:#000;border-radius:16px;min-height:0}' +
  '.akr-wait{position:absolute;inset:12px;display:grid;place-items:center;text-align:center;padding:24px;color:#d7e8dd;pointer-events:none}.akr-wait b{display:block;font-size:18px;color:#fff;margin-bottom:6px}' +
  '.akr-local{position:absolute;right:24px;bottom:24px;width:clamp(110px,22vw,220px);aspect-ratio:4/3;object-fit:cover;border-radius:12px;border:2px solid #fad201;transform:scaleX(-1);background:#1a2a21}' +
  '.akr-bar{display:flex;gap:10px;justify-content:center;padding:12px 12px max(12px,env(safe-area-inset-bottom));flex-wrap:wrap;border-top:1px solid #1f3a2b}' +
  '.akr-bar button,.akr-box button{min-height:46px;border-radius:999px;border:1.5px solid #fff;background:transparent;color:#fff;font:600 14px Inter,system-ui,sans-serif;padding:8px 18px;cursor:pointer}.akr-bar button:disabled{opacity:.45;cursor:not-allowed}' +
  '.akr-bar .off{background:#fff;color:#0b1510}.akr-bar .end{background:#d1242f;border-color:#d1242f}.akr-bar .recb{border-color:#ff8a8a}.akr-bar .recb.on{background:#d1242f;border-color:#d1242f}' +
  '.akr-box{position:absolute;left:50%;top:22px;transform:translateX(-50%);background:#fff;color:#141414;border-radius:16px;padding:16px;width:min(520px,calc(100% - 32px));display:grid;gap:10px;box-shadow:0 20px 50px -15px #000;border:3px solid #fad201;z-index:2}' +
  '.akr-box p{margin:0}.akr-box .row{display:flex;gap:8px;flex-wrap:wrap}.akr-box button{border-color:#141414;color:#141414}.akr-box button.go{background:#1a8f4e;border-color:#1a8f4e;color:#fff}' +
  '.akr-tip{font-size:13px;color:#b9d6c4;text-align:center;padding:0 16px}' +
  '@media(max-width:600px){.akr-local{right:18px;bottom:18px;width:96px}.akr-bar button{padding:8px 12px;font-size:13px}}';

/* ------------------------------------------------------------------ */
function Room(o) {
  this.o = o; this.role = o.role; this.peer = o.peerName || (o.role === 'e' ? 'the applicant' : 'the employer');
  this.pc = null; this.dc = null; this.offerId = 0; this.connected = false; this.closed = false; this.rec = null;
  this.everConnected = false; this.connectedAt = 0; this.lastRestart = 0; this.peerHere = false; this.asking = false;
  this.build(); this.start();
}
Room.prototype.build = function () {
  if (!document.getElementById('akrCss')) { var s = document.createElement('style'); s.id = 'akrCss'; s.textContent = CSS; document.head.appendChild(s); }
  var el = this.el = document.createElement('div');
  el.className = 'akroom'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Live interview');
  el.innerHTML = '<div class="akr-top"><span class="akr-title">' + esc(this.o.title || 'Live interview') + '</span><span class="akr-status" aria-live="polite"></span><span class="akr-rec" hidden>● REC</span><span class="akr-time"></span></div>' +
    '<div class="akr-stage"><video class="akr-remote" autoplay playsinline></video><div class="akr-wait"></div><video class="akr-local" autoplay playsinline muted></video></div>' +
    '<div><p class="akr-tip"></p><div class="akr-bar"><button type="button" data-k="mic">Mute</button><button type="button" data-k="cam">Camera off</button>' +
    (this.role === 'e' ? '<button type="button" class="recb" data-k="rec" disabled>Record</button>' : '<button type="button" class="recb" data-k="recstop" hidden>Stop recording</button>') +
    '<button type="button" class="end" data-k="leave">Leave interview</button></div></div>';
  document.body.appendChild(el);
  this.q = function (s) { return el.querySelector(s); };
  var self = this;
  el.addEventListener('click', function (e) { var b = e.target.closest('button[data-k]'); if (b) self.click(b.dataset.k, b); });
  this.unload = function (e) {
    var base = { app: self.o.app, w: self.o.w };
    try { navigator.sendBeacon('/api/rtc', JSON.stringify(Object.assign({ op: 'send', msg: { t: 'bye' } }, base))); } catch (x) {}
    if (self.rec) { e.preventDefault(); e.returnValue = ''; }
  };
  window.addEventListener('beforeunload', this.unload);
  this.tick = setInterval(function () { if (self.connected) self.q('.akr-time').textContent = clock(Date.now() - self.connectedAt); }, 1000);
  this.wait('Starting your camera and microphone…', 'Your browser will ask for permission. Choose Allow.');
  this.tip('The interview can be recorded only if both of you agree.');
};
Room.prototype.status = function (t) { this.q('.akr-status').textContent = t; };
Room.prototype.tip = function (t) { this.q('.akr-tip').textContent = t || ''; };
Room.prototype.wait = function (title, sub) { var w = this.q('.akr-wait'); if (!title) { w.innerHTML = ''; w.hidden = true; return; } w.hidden = false; w.innerHTML = '<div><b>' + esc(title) + '</b>' + esc(sub || '') + '</div>'; };
Room.prototype.box = function (html) { var old = this.q('.akr-box'); if (old) old.remove(); if (!html) return null; var b = document.createElement('div'); b.className = 'akr-box'; b.setAttribute('role', 'alertdialog'); b.innerHTML = html; this.q('.akr-stage').appendChild(b); var f = b.querySelector('button'); if (f) f.focus(); return b; };

Room.prototype.getMedia = function () {
  var self = this;
  var v = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 } }, a = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  return navigator.mediaDevices.getUserMedia({ audio: a, video: v })
    .catch(function () { return navigator.mediaDevices.getUserMedia({ audio: a }).then(function (s) { self.tip('Your camera isn’t available, so you joined with audio only.'); return s; }); })
    .then(function (s) { self.local = s; self.q('.akr-local').srcObject = s; if (!s.getVideoTracks().length) { self.q('.akr-local').hidden = true; self.q('[data-k=cam]').disabled = true; } return true; })
    .catch(function () {
      self.wait('Camera and microphone are blocked', 'Allow them for this site in your browser settings (the lock icon next to the address), then try again.');
      self.box('<p><b>AKAZI HUB needs your microphone</b> (and camera if you have one) for the interview.</p><div class="row"><button type="button" class="go" data-retry>Try again</button><button type="button" data-close>Close</button></div>');
      var b = self.q('.akr-box');
      b.querySelector('[data-retry]').onclick = function () { self.box(null); self.getMedia().then(function (ok) { if (ok) self.join(); }); };
      b.querySelector('[data-close]').onclick = function () { self.close(); };
      return false;
    });
};

Room.prototype.api = function (op, extra) { return post('/api/rtc', Object.assign({ op: op, app: this.o.app, w: this.o.w }, extra || {})); };
Room.prototype.send = function (msg) { return this.api('send', { msg: msg }).catch(function () {}); };
Room.prototype.ctl = function (msg) { if (this.dc && this.dc.readyState === 'open') { try { this.dc.send(JSON.stringify(msg)); return; } catch (e) {} } this.send(msg); };

Room.prototype.start = function () { var self = this; this.getMedia().then(function (ok) { if (ok) self.join(); }); };
Room.prototype.join = function () {
  var self = this;
  this.wait('Joining…');
  return this.api('join').then(function (j) {
    self.ice = j.ice || [];
    self.setPeerHere(j.peerHere);
    self.send({ t: 'ready' });
    self.poll();
    self.slow = setTimeout(function () {
      if (!self.connected && self.peerHere && !self.closed) self.tip('Connecting is taking long. If it doesn’t work, one of you may be on a network that blocks video calls: try Wi-Fi or another network.');
    }, 30000);
  }).catch(function (e) {
    self.wait('Could not open the interview room', e.message || 'Check your connection and try again.');
    self.box('<p>' + esc(e.message || 'Something went wrong.') + '</p><div class="row"><button type="button" class="go" data-retry>Try again</button><button type="button" data-close>Close</button></div>');
    var b = self.q('.akr-box');
    b.querySelector('[data-retry]').onclick = function () { self.box(null); self.join(); };
    b.querySelector('[data-close]').onclick = function () { self.close(); };
  });
};
Room.prototype.setPeerHere = function (on) {
  this.peerHere = !!on;
  if (this.connected) return;
  if (on) { this.status('Connecting to ' + this.peer + '…'); this.wait('Connecting…', this.peer + ' is here.'); }
  else { this.status('Waiting for ' + this.peer); this.wait('Waiting for ' + this.peer + ' to join', 'Keep this page open. The call starts as soon as they join.'); }
};
Room.prototype.poll = function () {
  var self = this;
  if (this.closed) return;
  clearTimeout(this.pt);
  this.api('recv').then(function (j) {
    self.setPeerHere(j.peerHere);
    var p = Promise.resolve();
    (j.msgs || []).forEach(function (x) { p = p.then(function () { return self.onMsg(x.m, 'sig'); }).catch(function (e) { console.warn('AKAZI room', e); }); });
    return p;
  }).catch(function (e) {
    if (e.status === 401 || e.status === 403 || e.status === 404) { self.closed = true; self.wait('You can’t join this interview', e.message); }
  }).then(function () {
    if (self.closed) return;
    // Fast while connecting; once connected, the call's own data channel carries messages.
    var fast = !self.connected || self.asking;
    self.pt = setTimeout(function () { self.poll(); }, fast ? 900 : 7000);
  });
};

Room.prototype.newPc = function () {
  var self = this;
  if (this.pc) { try { this.pc.close(); } catch (e) {} }
  this.dc = null;
  var pc = this.pc = new RTCPeerConnection({ iceServers: this.ice });
  this.local.getTracks().forEach(function (t) { pc.addTrack(t, self.local); });
  pc.ontrack = function (e) {
    var s = e.streams && e.streams[0];
    if (!s) { s = self.remote && self.remote.active ? self.remote : new MediaStream(); s.addTrack(e.track); }
    if (self.remote !== s) { self.remote = s; var v = self.q('.akr-remote'); v.srcObject = s; v.play().catch(function () { self.tip('Tap anywhere to hear ' + self.peer + '.'); document.addEventListener('click', function () { v.play().catch(function () {}); self.tip(''); }, { once: true }); }); }
    if (self.rec && e.track.kind === 'audio') self.recAudio(self.rec, new MediaStream([e.track]));
  };
  pc.onconnectionstatechange = function () { if (pc === self.pc) self.onState(pc.connectionState); };
  pc.oniceconnectionstatechange = function () { if (pc === self.pc && !('connectionState' in pc)) self.onState(pc.iceConnectionState); };
  return pc;
};
Room.prototype.setDc = function (dc) {
  var self = this; this.dc = dc;
  dc.onmessage = function (e) { try { self.onMsg(JSON.parse(e.data), 'dc'); } catch (x) {} };
};
Room.prototype.makeOffer = function () {
  var self = this, pc = this.newPc(), id = ++this.offerId;
  this.setDc(pc.createDataChannel('ctl'));
  return pc.createOffer().then(function (d) { return pc.setLocalDescription(d); })
    .then(function () { return waitIce(pc, 3000); })
    .then(function () { if (id === self.offerId && !self.closed) self.send({ t: 'offer', id: id, sdp: pc.localDescription.sdp }); });
};
Room.prototype.acceptOffer = function (m) {
  var self = this, pc = this.newPc();
  pc.ondatachannel = function (e) { if (pc === self.pc) self.setDc(e.channel); };
  return pc.setRemoteDescription({ type: 'offer', sdp: m.sdp })
    .then(function () { return pc.createAnswer(); })
    .then(function (d) { return pc.setLocalDescription(d); })
    .then(function () { return waitIce(pc, 3000); })
    .then(function () { if (pc === self.pc && !self.closed) self.send({ t: 'answer', id: m.id, sdp: pc.localDescription.sdp }); });
};
Room.prototype.restart = function () {
  if (this.closed || Date.now() - this.lastRestart < 5000) return;
  this.lastRestart = Date.now();
  if (this.role === 'e') this.makeOffer(); else this.send({ t: 'ready' });
};
Room.prototype.onState = function (s) {
  var self = this;
  clearTimeout(this.dropT);
  if (s === 'connected' || s === 'completed') {
    if (!this.connected) { this.connected = true; if (!this.connectedAt) this.connectedAt = Date.now(); }
    this.status('Connected with ' + this.peer); this.wait(null); this.tip(this.rec ? 'Recording. Keep this tab open.' : '');
    clearTimeout(this.slow);
    if (this.role === 'e') this.q('[data-k=rec]').disabled = false;
    if (!this.everConnected) { this.everConnected = true; if (this.role === 'e') this.log({ what: 'start' }); }
  } else if (s === 'disconnected') {
    this.status('Connection unstable — reconnecting…');
    this.dropT = setTimeout(function () { self.connected = false; self.restart(); }, 6000);
  } else if (s === 'failed') {
    this.connected = false; this.status('Connection lost — reconnecting…'); this.restart();
  }
};

Room.prototype.onMsg = function (m, via) {
  if (!m || this.closed) return;
  var self = this;
  switch (m.t) {
    case 'ready':
      if (this.role === 'e') return this.makeOffer();
      if (via === 'sig') return this.send({ t: 'ready' });
      return;
    case 'offer': if (this.role === 'w') return this.acceptOffer(m); return;
    case 'answer':
      if (this.role === 'e' && m.id === this.offerId && this.pc && this.pc.signalingState === 'have-local-offer') return this.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      return;
    case 'bye': return this.peerLeft();
    case 'rec-ask': if (this.role === 'w') this.askConsent(); return;
    case 'rec-ok': if (this.role === 'e' && this.asking) { this.asking = false; this.box(null); return this.startRec(); } return;
    case 'rec-no':
      if (this.role === 'e' && this.asking) { this.asking = false; this.box(null); this.tip(this.peer + ' did not agree to recording. The interview continues without recording.'); this.q('[data-k=rec]').disabled = false; }
      return;
    case 'rec-on': if (this.role === 'w') { this.box(null); this.recUi(true); } return;
    case 'rec-off': if (this.role === 'w') this.recUi(false); return;
    case 'rec-stop': if (this.role === 'e' && this.rec) { this.tip(this.peer + ' stopped the recording.'); return this.stopRec(); } return;
  }
};
Room.prototype.peerLeft = function () {
  var self = this;
  this.connected = false;
  if (this.pc) { try { this.pc.close(); } catch (e) {} this.pc = null; }
  this.q('.akr-remote').srcObject = null;
  this.status(this.peer + ' left'); this.wait(this.peer + ' left the interview', 'You can wait here in case they come back, or leave.');
  if (this.role === 'e') this.q('[data-k=rec]').disabled = true;
  if (this.rec) this.stopRec();
  setTimeout(function () { if (!self.closed) self.send({ t: 'ready' }); }, 1500);
};

/* ---- consent ---- */
Room.prototype.askConsent = function () {
  var self = this;
  var b = this.box('<p><b>' + esc(this.peer) + ' would like to record this interview.</b></p><p>The recording is encrypted: only you and ' + esc(this.peer) + ' can watch it. You can stop it at any time, and saying no will not count against you.</p>' +
    '<div class="row"><button type="button" class="go" data-yes>Allow recording</button><button type="button" data-no>Don’t record</button></div>');
  b.querySelector('[data-yes]').onclick = function () { self.box(null); self.ctl({ t: 'rec-ok' }); self.log({ what: 'consent', ok: true }); };
  b.querySelector('[data-no]').onclick = function () { self.box(null); self.ctl({ t: 'rec-no' }); self.log({ what: 'consent', ok: false }); };
};
Room.prototype.recUi = function (on) {
  this.q('.akr-rec').hidden = !on;
  var b = this.q(this.role === 'e' ? '[data-k=rec]' : '[data-k=recstop]');
  if (this.role === 'e') { b.textContent = on ? 'Stop recording' : 'Record'; b.classList.toggle('on', on); }
  else b.hidden = !on;
  this.tip(on ? (this.role === 'e' ? 'Recording. Keep this tab open until you stop.' : this.peer + ' is recording this interview with your permission.') : '');
};

/* ---- recording (employer's browser) ---- */
Room.prototype.askRecord = function () {
  var self = this;
  if (!this.connected) return;
  if (pickMime() === null) { this.tip('This browser can’t record. Use Chrome, Edge or Firefox on a computer.'); return; }
  // Created during the click so the browser allows sound capture.
  try { this.ac = this.ac || new (window.AudioContext || window.webkitAudioContext)(); this.ac.resume(); } catch (e) {}
  this.asking = true;
  this.q('[data-k=rec]').disabled = true;
  this.box('<p><b>Waiting for ' + esc(this.peer) + ' to agree…</b></p><p>Recording starts only if they say yes.</p><div class="row"><button type="button" data-cancel>Cancel</button></div>');
  this.q('.akr-box [data-cancel]').onclick = function () { self.asking = false; self.box(null); self.q('[data-k=rec]').disabled = false; };
  this.ctl({ t: 'rec-ask' });
  this.poll();
  setTimeout(function () { if (self.asking) { self.asking = false; self.box(null); self.q('[data-k=rec]').disabled = false; self.tip(self.peer + ' didn’t answer the recording request.'); } }, 60000);
};
Room.prototype.recAudio = function (R, stream) {
  try { var n = R.ac.createMediaStreamSource(stream); n.connect(R.dest); R.srcs.push(n); } catch (e) {}
};
Room.prototype.startRec = function () {
  var self = this;
  if (this.rec) return;
  var mime = pickMime();
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']).then(function (key) {
    return crypto.subtle.exportKey('raw', key).then(function (raw) {
      var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
      var ctx = canvas.getContext('2d'), rv = self.q('.akr-remote'), lv = self.q('.akr-local');
      var ac = self.ac || new (window.AudioContext || window.webkitAudioContext)();
      self.ac = ac; ac.resume && ac.resume();
      var R = { rid: rid(), key: key, raw: b64(raw), t: Date.now(), seq: 0, done: 0, all: [], failed: 0, a: null, noStorage: false, chain: Promise.resolve(), ac: ac, dest: ac.createMediaStreamDestination(), srcs: [] };
      function cover(v, x, y, w, h) {
        if (!v.videoWidth) return false;
        var s = Math.max(w / v.videoWidth, h / v.videoHeight), sw = w / s, sh = h / s;
        ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, x, y, w, h); return true;
      }
      function draw() {
        ctx.fillStyle = '#0b1510'; ctx.fillRect(0, 0, W, H);
        if (!cover(rv, 0, 0, W, H)) { ctx.fillStyle = '#b9d6c4'; ctx.font = '600 24px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(self.connected ? self.peer + ' (audio only)' : 'Waiting for ' + self.peer, W / 2, H / 2); ctx.textAlign = 'left'; }
        if (lv.videoWidth && !lv.hidden) { ctx.fillStyle = '#fad201'; ctx.fillRect(W - 234, H - 174, 220, 164); cover(lv, W - 232, H - 172, 216, 160); }
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, 30);
        ctx.fillStyle = '#fff'; ctx.font = '600 15px sans-serif';
        ctx.fillText('AKAZI HUB · ' + (self.o.title || 'Interview') + ' · ' + new Date().toLocaleString(), 12, 20);
      }
      R.timer = setInterval(draw, 1000 / FPS); draw();
      self.recAudio(R, self.local);
      if (self.remote) self.recAudio(R, self.remote);
      var tracks = canvas.captureStream(FPS).getVideoTracks().concat(R.dest.stream.getAudioTracks());
      var mr = R.mr = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 600000, audioBitsPerSecond: 48000 } : undefined);
      R.mime = (mr.mimeType || mime || 'video/webm').split(';')[0];
      mr.ondataavailable = function (e) { if (e.data && e.data.size) self.piece(R, e.data); };
      mr.start(PIECE_MS);
      self.rec = R;
      self.ctl({ t: 'rec-on' }); self.recUi(true); self.q('[data-k=rec]').disabled = false;
      self.log({ what: 'rec-start' });
      self.saveMeta(R, 'recording');
    });
  }).catch(function (e) { console.error(e); self.tip('Recording could not start in this browser.'); self.q('[data-k=rec]').disabled = false; });
};
// Encrypt one 10-second piece and store it. Pieces are kept in memory too, so the employer can
// still download the recording if the upload fails.
Room.prototype.piece = function (R, blob) {
  var self = this, seq = R.seq++;
  R.all[seq] = blob;
  R.chain = R.chain.then(function () {
    if (R.noStorage) return;
    return blob.arrayBuffer().then(function (plain) {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, R.key, plain).then(function (ct) {
        var out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12);
        var url = '/api/rec?' + qs({ op: 'put', app: self.o.app, w: self.o.w, rid: R.rid, seq: seq });
        function attempt(n) {
          return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: out })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
              if (r.status === 503) { R.noStorage = true; return; }
              if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
              R.a = j.a;
            }); })
            .catch(function (e) { if (n >= 3) { R.failed++; return; } return sleep(1500 * n).then(function () { return attempt(n + 1); }); });
        }
        return attempt(1);
      });
    });
  }).then(function () { R.done = seq + 1; if (seq % 6 === 5 && !R.noStorage) self.saveMeta(R, 'recording'); }).catch(function (e) { R.failed++; console.warn(e); });
};
Room.prototype.saveMeta = function (R, state) {
  if (!this.o.onRec) return Promise.resolve();
  var end = R.end || Date.now();
  return Promise.resolve(this.o.onRec({ rid: R.rid, t: R.t, end: end, dur: end - R.t, mime: R.mime, key: R.raw, a: R.a, n: R.seq, missing: R.failed, state: state })).catch(function () {});
};
Room.prototype.stopRec = function () {
  var self = this, R = this.rec;
  if (!R) return Promise.resolve();
  this.rec = null;
  this.ctl({ t: 'rec-off' }); this.recUi(false);
  var btn = this.q('[data-k=rec]'); if (btn) btn.disabled = true;
  this.status('Saving the recording…');
  return new Promise(function (res) { R.mr.onstop = res; try { R.mr.stop(); } catch (e) { res(); } })
    .then(function () { return sleep(50); })
    .then(function () { return R.chain; })
    .then(function () {
      clearInterval(R.timer); R.srcs.forEach(function (n) { try { n.disconnect(); } catch (e) {} });
      R.end = Date.now();
      if (btn) btn.disabled = !self.connected;
      self.status(self.connected ? 'Connected with ' + self.peer : 'Recording saved');
      var saved = !R.noStorage;
      if (R.noStorage || R.failed) {
        // Keep the employer's copy safe on their own device.
        var blob = new Blob(R.all.filter(Boolean), { type: R.mime });
        download(blob, 'AKAZI-HUB-interview-' + new Date(R.t).toISOString().slice(0, 16).replace(/[:T]/g, '-') + (R.mime.indexOf('mp4') >= 0 ? '.mp4' : '.webm'));
        self.tip(R.noStorage ? 'Recording storage isn’t connected on this website, so the recording was downloaded to this device instead.' : 'Some pieces could not be uploaded, so a full copy was also downloaded to this device.');
      } else self.tip('Recording saved. You and ' + self.peer + ' can watch it on the application.');
      self.log({ what: 'rec-saved', dur: R.end - R.t, saved: saved, complete: !R.failed });
      return saved ? self.saveMeta(R, 'done') : null;
    });
};

/* ---- buttons ---- */
Room.prototype.click = function (k, b) {
  var self = this;
  if (k === 'mic') { var on = !this.local.getAudioTracks().every(function (t) { return !t.enabled; }); this.local.getAudioTracks().forEach(function (t) { t.enabled = !on; }); b.textContent = on ? 'Unmute' : 'Mute'; b.classList.toggle('off', on); }
  else if (k === 'cam') { var con = this.local.getVideoTracks().some(function (t) { return t.enabled; }); this.local.getVideoTracks().forEach(function (t) { t.enabled = !con; }); b.textContent = con ? 'Camera on' : 'Camera off'; b.classList.toggle('off', con); }
  else if (k === 'rec') { if (this.rec) this.stopRec(); else this.askRecord(); }
  else if (k === 'recstop') { this.ctl({ t: 'rec-stop' }); this.log({ what: 'consent', ok: false, stopped: true }); this.recUi(false); }
  else if (k === 'leave') {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to leave'; setTimeout(function () { delete b.dataset.sure; b.textContent = 'Leave interview'; }, 4000); return; }
    b.disabled = true; this.leave();
  }
};
Room.prototype.log = function (p) { if (this.o.onLog) Promise.resolve(this.o.onLog(p)).catch(function () {}); };
Room.prototype.leave = function () {
  var self = this;
  return this.stopRec().then(function () {
    self.ctl({ t: 'bye' }); self.send({ t: 'bye' });
    if (self.role === 'e' && self.everConnected) self.log({ what: 'end', dur: Date.now() - self.connectedAt });
    return self.api('leave').catch(function () {});
  }).then(function () { self.close(); });
};
Room.prototype.close = function () {
  this.closed = true; clearTimeout(this.pt); clearTimeout(this.slow); clearTimeout(this.dropT); clearInterval(this.tick);
  window.removeEventListener('beforeunload', this.unload);
  if (this.pc) try { this.pc.close(); } catch (e) {}
  if (this.local) this.local.getTracks().forEach(function (t) { t.stop(); });
  if (this.ac) try { this.ac.close(); } catch (e) {}
  this.el.remove();
  current = null;
  if (this.o.onClose) try { this.o.onClose(); } catch (e) {}
};

/* ---- watching and downloading saved recordings ---- */
function download(blob, name) {
  var u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
}
var cache = {};
function load(meta, progress) {
  if (cache[meta.rid]) return Promise.resolve(cache[meta.rid]);
  var base = { app: meta.app, w: meta.w, rid: meta.rid };
  return Promise.all([
    crypto.subtle.importKey('raw', ub64(meta.key), 'AES-GCM', false, ['decrypt']),
    fetch('/api/rec?' + qs(Object.assign({ op: 'list' }, base)), { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not load the recording.'); return j.pieces || []; }); }),
  ]).then(function (x) {
    var key = x[0], list = x[1], parts = [], i = 0;
    if (!list.length) throw new Error('This recording has no saved pieces.');
    var chain = Promise.resolve();
    list.forEach(function (p) {
      chain = chain.then(function () {
        return fetch('/api/rec?' + qs(Object.assign({ op: 'get', p: p, a: meta.a || 'private' }, base)), { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('A piece of the recording could not be loaded.'); return r.arrayBuffer(); })
          .then(function (buf) { var u8 = new Uint8Array(buf); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12)); })
          .then(function (plain) { parts.push(plain); if (progress) progress(++i / list.length); });
      });
    });
    return chain.then(function () { var b = new Blob(parts, { type: meta.mime || 'video/webm' }); cache[meta.rid] = b; return b; });
  });
}
function play(meta, el) {
  if (!el) return;
  el.innerHTML = '<p class="note" style="margin:0">Loading and decrypting the recording… <b>0%</b></p>';
  return load(meta, function (f) { var b = el.querySelector('b'); if (b) b.textContent = Math.round(f * 100) + '%'; }).then(function (blob) {
    el.innerHTML = '';
    var v = document.createElement('video');
    v.controls = true; v.playsInline = true; v.style.cssText = 'width:100%;max-height:60vh;border-radius:12px;background:#000';
    v.src = URL.createObjectURL(blob);
    // Recordings made in the browser don't store their length; this makes the seek bar work.
    v.addEventListener('loadedmetadata', function fix() { if (v.duration === Infinity) { v.currentTime = 1e101; v.addEventListener('timeupdate', function t() { v.removeEventListener('timeupdate', t); v.currentTime = 0; }); } v.removeEventListener('loadedmetadata', fix); });
    el.appendChild(v);
  }).catch(function (e) { el.innerHTML = '<p class="msg">' + esc(e.message || 'The recording could not be opened.') + '</p>'; });
}
function save(meta, name) {
  return load(meta).then(function (blob) { download(blob, (name || 'AKAZI-HUB-interview') + ((meta.mime || '').indexOf('mp4') >= 0 ? '.mp4' : '.webm')); });
}
function remove(meta) { delete cache[meta.rid]; return post('/api/rec?op=delete', { app: meta.app, w: meta.w, rid: meta.rid }); }

window.AkaziRoom = {
  unavailable: unavailable,
  open: function (o) { if (current) { current.el.focus(); return current; } current = new Room(o); return current; },
  isOpen: function () { return !!current; },
  play: play, download: save, remove: remove,
};
})();
