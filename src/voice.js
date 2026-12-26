/* PARK PALS - voice chat: a small WebRTC mesh, signalled through the same room
   API the game already polls. Push-to-talk by default.
   Everything is optional: if the browser blocks the mic, the game keeps working. */
(function () {
  'use strict';

  var STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
  /* STUN alone cannot connect every pair of phones (symmetric NAT / some
     mobile carriers), so the host can add a TURN relay. server.py fills
     window.PP_ICE from TURN_URL / TURN_USER / TURN_PASS - no code change
     needed when the credentials arrive. */
  var ICE = STUN.slice();
  (function () {
    var extra = (typeof window !== 'undefined' && window.PP_ICE) || [];
    for (var i = 0; i < extra.length; i++) {
      if (extra[i] && extra[i].urls) ICE.push(extra[i]);
    }
  })();

  var V = {
    stream: null,          // our mic
    peers: {},             // pid -> {pc, audio, pending:[], ready:false}
    live: false,           // mic actually open
    ptt: false,            // push-to-talk held
    open: false,           // open-mic mode
    speaker: false,        // speaker muted?
    err: '',
    started: false,
    ready: false,
    api: null,
    room: null
  };

  function $(id) { return document.getElementById(id); }

  function say(msg) {
    V.err = msg || '';
    var el = $('voiceMsg');
    if (el) {
      el.textContent = V.err;
      el.classList.toggle('on', !!V.err);
    }
  }

  function secure() {
    return window.isSecureContext ||
      location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  }

  /* ---------------- mic ---------------- */

  function askMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say(secure()
        ? 'المايك مش متاح في المتصفح ده'
        : 'الصوت محتاج لينك آمن (https). على اللان العادي المتصفح بيمنع المايك.');
      return Promise.resolve(null);
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
    }).then(function (stream) {
      V.stream = stream;
      applyPTT();
      say('');
      return stream;
    }).catch(function (e) {
      var name = (e && e.name) || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') say('رفضت إذن المايك. اضغط على المايك تاني ووافق من المتصفح.');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') say('مفيش مايك متاح على الجهاز ده.');
      else say('المايك مش شغال (' + name + ')');
      return null;
    });
  }

  function applyPTT() {
    if (!V.stream) return;
    var want = V.open || V.ptt;
    V.stream.getAudioTracks().forEach(function (t) { t.enabled = want; });
    V.live = want;
    var b = $('btnTalk');
    if (b) b.classList.toggle('live', want);
    var m = $('btnMicMode');
    if (m) m.textContent = V.open ? 'مايك مفتوح' : 'اضغط للتكلم';
  }

  /* ---------------- peers ---------------- */

  function log(m) {
    (window.__VLOG = window.__VLOG || []).push(m);
    if (window.__VLOG.length > 200) window.__VLOG.shift();
  }

  function send(to, payload) {
    log('POST ' + payload.type);
    return V.api('/api/signal', {
      code: V.room.code, pid: V.room.pid, token: V.room.token, to: to, data: payload
    }).then(function (r) { log('POST ' + payload.type + ' -> ' + JSON.stringify(r)); return r; })
      .catch(function (e) { log('POST ' + payload.type + ' FAILED ' + e); });
  }

  function peerFor(pid) {
    if (V.peers[pid]) return V.peers[pid];
    var pc = new RTCPeerConnection({ iceServers: ICE });
    var e = { pc: pc, pending: [], audio: null, ready: false, offered: false };

    if (V.stream) {
      V.stream.getAudioTracks().forEach(function (t) { pc.addTrack(t, V.stream); });
    } else {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.onicecandidate = function (ev) {
      if (ev.candidate) send(pid, { type: 'candidate', candidate: ev.candidate.toJSON() });
    };
    pc.ontrack = function (ev) {
      log('ontrack ' + pid);
      if (!e.audio) {
        e.audio = document.createElement('audio');
        e.audio.autoplay = true;
        e.audio.playsInline = true;
        e.audio.muted = V.speaker;
        document.body.appendChild(e.audio);
      }
      e.audio.srcObject = ev.streams[0];
      var pr = e.audio.play();
      if (pr && pr.catch) pr.catch(function () {});
    };
    var statsTimer = setInterval(function () {
      if (!pc.getStats) return;
      pc.getStats(null).then(function (rep) {
        rep.forEach(function (r) {
          if (r.type === 'inbound-rtp' && r.kind === 'audio' && r.bytesReceived) e.bytes = r.bytesReceived;
        });
      }).catch(function () {});
    }, 1000);
    e.stopStats = function () { clearInterval(statsTimer); };

    pc.onconnectionstatechange = function () {
      log('conn ' + pid + ' = ' + pc.connectionState);
      e.ready = pc.connectionState === 'connected';
    };

    V.peers[pid] = e;
    return e;
  }

  function makeOffer(pid) {
    var e = peerFor(pid);
    if (e.offered) return;
    e.offered = true;
    e.pc.createOffer()
      .then(function (o) { return e.pc.setLocalDescription(o); })
      .then(function () { return send(pid, { type: 'offer', sdp: e.pc.localDescription.sdp }); })
      .catch(function (err) { log('offer failed ' + err); e.offered = false; });
  }

  function onSignal(from, data) {
    if (!data || !data.type) return;
    log('recv ' + data.type + ' from ' + from);
    var e = peerFor(from);
    var pc = e.pc;
    if (data.type === 'offer') {
      pc.setRemoteDescription({ type: 'offer', sdp: data.sdp })
        .then(function () { return pc.createAnswer(); })
        .then(function (a) { return pc.setLocalDescription(a); })
        .then(function () {
          flush(e);
          return send(from, { type: 'answer', sdp: pc.localDescription.sdp });
        })
        .catch(function (err) { log('answer failed ' + err); });
    } else if (data.type === 'answer') {
      pc.setRemoteDescription({ type: 'answer', sdp: data.sdp })
        .then(function () { flush(e); })
        .catch(function (err) { log('setRemote(answer) failed ' + err); });
    } else if (data.type === 'candidate') {
      if (pc.remoteDescription && pc.remoteDescription.type) {
        pc.addIceCandidate(data.candidate).catch(function () {});
      } else {
        e.pending.push(data.candidate);
      }
    }
  }

  function flush(e) {
    var list = e.pending.splice(0, e.pending.length);
    list.forEach(function (c) { e.pc.addIceCandidate(c).catch(function () {}); });
  }

  /* ---------------- public ---------------- */

  var VOICE = {
    /* called from client.js after every sync, with the raw server state */
    onState: function (s, room, api) {
      V.room = room; V.api = api;
      /* hold signalling until our mic is ready - the server hands each blob out
         only once, so dropping one here would strand the handshake */
      if (s.sig && s.sig.length) V.queue = (V.queue || []).concat(s.sig);
      if (!V.started || !V.ready) return;
      var mine = null, others = [];
      (s.players || []).forEach(function (q) {
        if (q.pid === room.pid) mine = q; else others.push(q);
      });
      var keep = {};
      others.forEach(function (q) { keep[q.pid] = 1; });
      Object.keys(V.peers).forEach(function (pid) {
        if (!keep[pid]) {
          try { V.peers[pid].pc.close(); } catch (e) {}
          if (V.peers[pid].audio) V.peers[pid].audio.remove();
          delete V.peers[pid];
        }
      });
      /* the lower index always makes the offer, so nobody glares */
      var myIdx = mine ? mine.index : 0;
      others.forEach(function (q) {
        var e = peerFor(q.pid);
        if (myIdx < q.index) makeOffer(q.pid);
        /* retry a handshake that never got answered */
        if (myIdx < q.index && e.offered && !e.pc.remoteDescription) {
          e.waited = (e.waited || 0) + 1;
          if (e.waited > 60 && (e.tries || 0) < 4) { e.tries = (e.tries || 0) + 1; e.waited = 0; e.offered = false; makeOffer(q.pid); }
        } else { e.waited = 0; }
      });
      var q0 = V.queue || [];
      V.queue = [];
      q0.forEach(function (m) { onSignal(m.from, m.data); });
      var b = $('btnTalk');
      if (b) b.disabled = !V.stream;
    },

    isLive: function () {
      return !!(V.stream && V.live);
    },

    isOn: function () { return V.started; },

    start: function () {
      V.started = true;
      return askMic().then(function (st) {
        V.ready = !!st;
        return st;
      });
    },

    stop: function () {
      V.started = false;
      if (V.stream) V.stream.getAudioTracks().forEach(function (t) { t.stop(); });
      Object.keys(V.peers).forEach(function (pid) {
        try { V.peers[pid].pc.close(); } catch (e) {}
        if (V.peers[pid].audio) V.peers[pid].audio.remove();
      });
      V.peers = {}; V.stream = null; V.live = false;
    },

    pttDown: function () { V.ptt = true; applyPTT(); },
    pttUp: function () { V.ptt = false; applyPTT(); },

    toggleOpen: function () {
      V.open = !V.open;
      applyPTT();
      var b = $('btnMicMode');
      if (b) b.classList.toggle('open', V.open);
    },

    toggleSpeaker: function () {
      V.speaker = !V.speaker;
      Object.keys(V.peers).forEach(function (pid) {
        if (V.peers[pid].audio) V.peers[pid].audio.muted = V.speaker;
      });
      var b = $('btnSpeaker');
      if (b) b.classList.toggle('off', V.speaker);
      return V.speaker;
    },

    /* how many audio bytes have actually arrived from each peer */
    audioStats: function () {
      var out = {};
      Object.keys(V.peers).forEach(function (pid) { out[pid] = V.peers[pid].bytes || 0; });
      return out;
    },

    state: function () {
      var dbg = {};
      Object.keys(V.peers).forEach(function (pid) {
        var pc = V.peers[pid].pc;
        dbg[pid] = { sig: pc.signalingState, ice: pc.iceConnectionState, conn: pc.connectionState };
      });
      return { started: V.started, live: V.live, peers: Object.keys(V.peers).length,
               connected: Object.keys(V.peers).filter(function (p) { return V.peers[p].ready; }).length,
               err: V.err, open: V.open, speaker: V.speaker, dbg: dbg,
               log: (window.__VLOG || []).slice(-40) };
    }
  };

  VOICE.hint = function () {
    if (V.started) return;
    say('دوس على 🎙 عشان تفتح المايك وتتكلم مع أصحابك');
  };

  /* ---- buttons ---- */
  function bind() {
    var talk = $('btnTalk');
    if (talk) {
      talk.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { talk.setPointerCapture(e.pointerId); } catch (err) {}
        if (!V.started) { VOICE.start(); }
        VOICE.pttDown();
      });
      function up() { VOICE.pttUp(); }
      talk.addEventListener('pointerup', up);
      talk.addEventListener('pointercancel', up);
      talk.addEventListener('lostpointercapture', up);
      talk.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    var mode = $('btnMicMode');
    if (mode) mode.addEventListener('click', function () {
      if (!V.started) VOICE.start();
      VOICE.toggleOpen();
    });
    var spk = $('btnSpeaker');
    if (spk) spk.addEventListener('click', function () { VOICE.toggleSpeaker(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();

  window.PPVoice = VOICE;
})();
