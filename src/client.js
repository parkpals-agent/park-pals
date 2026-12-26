/* PARK PALS - client: netcode, rope, touch/keyboard input, pastel pixel art. */
(function () {
  'use strict';

  var G = window.CatPark, L = G.LEVEL;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game'), ctx = canvas.getContext('2d');

  var UI = {
    menu: $('menu'), lobby: $('lobby'), win: $('win'), rotate: $('rotate'), pad: $('pad'),
    net: $('net'), players: $('players'), codeBig: $('codeBig'), hud: $('hud'),
    codeChip: $('codeChip'), hintCard: $('hintCard'), hintBtn: $('hintBtn'),
    btnStart: $('btnStart'), menuErr: $('menuErr'), winHint: $('winHint'), btnAgain: $('btnAgain')
  };

  var room = {
    code: null, pid: null, token: null, index: 0, host: false, started: false,
    gates: {}, plates: {}, gateOpen: false, won: false,
    level: 0, round: 0, count: 0, list: [],
    scene: 0, key: false, resets: 0, gotKey: false, sceneFlash: 0,
    deaths: 0, cleared: []
  };
  var me = null, myKind = null, remotes = {};
  var eggOwner = {};            /* the egg this phone is the one moving */
  var jumpPrev = false;
  var keys = { left: false, right: false, jump: false };
  var phase = 'menu';
  var gateAnim = {}, now = 0, acc = 0, lastT = 0, syncing = false, online = false;
  var plateWas = {}, diedOnce = false;
  var VW = 960, VH = 460;                 /* what the canvas shows, in world units */
  var cam = { x: 0, y: 0, zoom: 1 };
  var parts = [];
  var hudSig = '';
  var API_BASE = (typeof window.PP_API_BASE === 'string') ? window.PP_API_BASE : '';

  /* ---------------- palette (soft pastel, warm light) ---------------- */
  var C = {
    skyTop: '#a9dcf2', skyMid: '#d9eef8', skyBot: '#ffe9c9',
    sun: '#fff5bd', sunGlow: 'rgba(255,240,170,.55)',
    cloud: '#ffffff',
    hillFar: '#c6e6d4', hillMid: '#a5d8b8', hillNear: '#86cba0', tree: '#6fbb90',
    grass: '#8ad894', grassLt: '#aae6b1', grassDk: '#6cbf7a',
    soil: '#e3c79c', soilDk: '#cfae80', soilLine: '#b8976b',
    stone: '#d7d1e4', stoneDk: '#b8b0cb', stoneLine: '#a49cba',
    gate: '#c9c3da', gateDk: '#a79fc0', gateLt: '#e2ddef',
    plate: '#ffd166', plateDk: '#dfa92a', plateOn: '#7ee0a0', plateOnDk: '#3fbf74',
    flag: '#ff8fa3', pole: '#fff6e6',
    rope: '#d9a86a', ropeDk: '#8a6134', ropeLt: '#f5d8a8',
    ink: '#4a3f5c'
  };

  /* =====================  net  ===================== */

  function api(path, body) {
    return fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json(); });
  }

  function setNet(ok) {
    if (online === ok) return;
    online = ok;
    UI.net.classList.toggle('ok', ok);
  }

  function sync() {
    if (!room.code || syncing) return;
    syncing = true;
    var body = { code: room.code, pid: room.pid, token: room.token };
    if (myKind) body.kind = myKind;
    if (me) {
      body.p = {
        x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10,
        vx: Math.round(me.vx), face: me.face, air: !!me.air,
        /* the lean, not the speed: a pal pressed flat against a stone has no
           speed left but is still pushing, and the other phone has to know */
        axis: Math.round(inputNow().axis * 100) / 100,
        anim: Math.round(me.anim * 100) / 100
      };
      var on = G.plateOf(me);
      var held = on ? [on] : [];
      /* a crate or a resting egg presses a plate just like a pal does */
      G.cratePlates().forEach(function (id) { if (held.indexOf(id) < 0) held.push(id); });
      body.plates = held;
      var egg = ownedEgg();
      if (egg) body.egg = { id: egg.id, x: egg.x, y: egg.y, held: egg.held === room.index };
      body.goal = G.inGoal(me);
      body.key = !!room.gotKey;
      body.door = G.doorHit(me, room.scene);
      if (diedOnce) { body.died = true; diedOnce = false; }
      body.mic = !!(window.PPVoice && window.PPVoice.isLive());
    }
    api('/api/sync', body).then(function (s) {
      syncing = false;
      if (!s || !s.ok) { setNet(false); if (s && s.error === 'gone') dropToMenu('الغرفة قفلت'); return; }
      setNet(true);
      applyState(s);
    }).catch(function () { syncing = false; setNet(false); });
  }

  function applyState(s) {
    room.gates = s.gates || {};
    room.plates = s.plates || {};
    room.gateOpen = !!s.gateOpen;
    room.won = !!s.won;
    if (typeof s.scene === 'number') {
      if (s.scene !== room.scene) { room.scene = s.scene; room.sceneFlash = 2.4; room.gotKey = false; }
    }
    if (s.key) room.gotKey = true;
    if (typeof s.deaths === 'number') room.deaths = s.deaths;
    if (Array.isArray(s.cleared)) room.cleared = s.cleared;
    if (s.egg && s.egg.by !== room.pid) {
      var mineEgg = eggOwner[s.egg.id];
      if (!mineEgg) {
        (L.eggs || []).forEach(function (e) {
          if (e.id !== s.egg.id) return;
          e.x = s.egg.x; e.y = s.egg.y;
          e.held = s.egg.held ? -1 : null;
        });
      }
    }
    if (typeof s.resets === 'number' && s.resets !== room.resets) {
      room.resets = s.resets;
      resetEggs();
      if (me) {
        G.resetToScene(me, room.scene, room.index);
        puff(me.x + me.w / 2, me.y + me.h, 10, 'rgba(255,255,255,.9)', 2.6);
      }
      acc = 0;
    }
    room.list = s.players || [];
    room.count = room.list.length;
    room.host = (s.host === room.pid);
    if (typeof s.index === 'number') room.index = s.index;

    var seen = {};
    room.list.forEach(function (q) {
      seen[q.pid] = 1;
      if (q.pid === room.pid) { room.index = q.index; return; }
      var r = remotes[q.pid];
      if (!r) {
        r = remotes[q.pid] = {
          x: q.p ? q.p.x : L.spawnL.x, y: q.p ? q.p.y : L.spawnL.y,
          face: 1, anim: 0, air: false, color: G.COLORS[q.index % 4], kind: q.kind, index: q.index
        };
      }
      r.color = G.COLORS[q.index % 4];
      r.kind = q.kind || r.kind;
      r.index = q.index;
      if (q.p) {
        r.tx = q.p.x; r.ty = q.p.y; r.face = q.p.face || 1; r.air = !!q.p.air;
        r.vx = q.p.vx || 0;
        r.axis = (typeof q.p.axis === 'number') ? q.p.axis : 0;
        var tn = Date.now() / 1000;
        r.buf = r.buf || [];
        var last = r.buf[r.buf.length - 1];
        if (!last || Math.abs(last.x - q.p.x) > 0.01 || Math.abs(last.y - q.p.y) > 0.01) {
          r.buf.push({ t: tn, x: q.p.x, y: q.p.y });
          if (r.buf.length > 12) r.buf.shift();
        }
      }
    });
    Object.keys(remotes).forEach(function (k) { if (!seen[k]) delete remotes[k]; });

    if (typeof s.level === 'number' && s.level !== room.level) {
      room.level = s.level;
      if (phase !== 'menu') startGame();
    }
    if (s.round !== room.round) { room.round = s.round; if (phase !== 'menu') startGame(); }
    if (s.started && (phase === 'lobby' || phase === 'menu')) startGame();
    if (phase === 'lobby') renderLobby();
    if (s.won && phase === 'play') { phase = 'win'; setPhase(); }
    if (window.PPVoice && window.PPVoice.isOn()) window.PPVoice.onState(s, room, api);
    if (phase === 'play') renderHud();
  }

  /* =====================  phases  ===================== */

  function setPhase() {
    UI.menu.classList.toggle('on', phase === 'menu');
    UI.lobby.classList.toggle('on', phase === 'lobby');
    UI.win.classList.toggle('on', phase === 'win');
    UI.pad.classList.toggle('on', phase === 'play');
    UI.hud.classList.toggle('on', phase === 'play');
    keys.left = keys.right = keys.jump = false;
    if (room.code) UI.codeChip.textContent = room.code;
    if (phase === 'play') { renderHud(); showHint(); }
    if (phase === 'win') {
      var ws = $('winSub');
      if (ws) ws.textContent = 'المرحلة ' + (room.level + 1) + ' — ' + (G.LEVEL.name || '');
    }
    checkOrientation();
  }

  function checkOrientation() {
    var portrait = window.innerHeight > window.innerWidth * 1.04;
    var touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    UI.rotate.classList.toggle('on', portrait && touch && phase === 'play');
  }

  function startGame() {
    G.setPlayerCount((room.list && room.list.length) || room.count || 2);
    G.setLevel(room.level);
    L = G.LEVEL;
    gateAnim = {};
    room.gotKey = false;
    room.sceneFlash = 2.4;
    if (!me) me = G.createPlayer(room.index, room.pid);
    else G.resetToStart(me, room.index, room.scene);
    me.kind = myKind || me.kind;
    remotes = {};
    parts = [];
    acc = 0;
    phase = 'play';
    setPhase();
    if (window.PPVoice) {
      window.PPVoice.hint();
      setTimeout(function () { if (window.PPVoice && !window.PPVoice.isOn()) {
        var m = document.getElementById('voiceMsg'); if (m) m.classList.remove('on');
      } }, 7000);
    }
  }

  function dropToMenu(msg) {
    room.code = null; room.pid = null; room.token = null; room.started = false;
    me = null; remotes = {}; phase = 'menu'; setPhase();
    UI.menuErr.textContent = msg || '';
  }

  function renderLobby() {
    UI.codeBig.textContent = room.code || '----';
    var html = '';
    room.list.forEach(function (q) {
      var mine = q.pid === room.pid;
      var kind = mine ? (myKind || q.kind) : q.kind;
      html += '<div class="chip' + (mine ? ' me' : '') + '" data-mine="' + (mine ? 1 : 0) + '">' +
              '<span class="dot" style="background:' + G.COLORS[q.index % 4] + '"></span>' +
              '<span>' + (kind === 'duck' ? '🦆 بطة' : '🐕 كلب') + '</span>' +
              (mine ? '<span class="me-tag">أنت</span>' : '') + '</div>';
    });
    UI.players.innerHTML = html;
    UI.btnStart.disabled = !(room.host && room.count >= 2);
    UI.btnStart.textContent = !room.host ? 'استنى صاحبك يبدأ'
      : (room.count < 2 ? 'محتاج لاعب تاني' : 'ابدأ');
    UI.winHint.textContent = room.host ? '' : 'صاحب الغرفة هو اللي بيبدأ';
    UI.btnAgain.style.display = room.host ? '' : 'none';
    var bs = $('btnSame');
    if (bs) bs.style.display = room.host ? '' : 'none';
  }

  function renderHud() {
    UI.codeChip.textContent = room.code || '----';
    var dc = document.getElementById('deathChip');
    if (dc) {
      dc.textContent = '💀 ' + (room.deaths || 0);
      if (room.deaths > 0) dc.classList.add('on'); else dc.classList.remove('on');
    }
    if (UI.hintCard && UI.hintCard.textContent !== (G.LEVEL.hint || '')) {
      UI.hintCard.textContent = G.LEVEL.hint || '';
    }
  }

  function showHint(ms) {
    if (!UI.hintCard) return;
    UI.hintCard.textContent = G.LEVEL.hint || '';
    UI.hintCard.classList.add('on');
    clearTimeout(showHint.t);
    showHint.t = setTimeout(function () { UI.hintCard.classList.remove('on'); }, ms || 6500);
  }

  /* =====================  input  ===================== */

  var KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'jump', ArrowUp: 'jump', KeyW: 'jump'
  };
  /* a room code is typed into a box: those keys belong to the box, not the pal
     (A and D are both movement keys and letters in the code alphabet) */
  function typing(e) {
    var t = e.target;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }
  window.addEventListener('keydown', function (e) {
    var k = KEYMAP[e.code];
    if (k && !typing(e)) { keys[k] = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', function (e) {
    var k = KEYMAP[e.code];
    if (k && !typing(e)) { keys[k] = false; e.preventDefault(); }
  });

  function hold(el, key) {
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      keys[key] = true; el.classList.add('down');
    });
    function up() { keys[key] = false; el.classList.remove('down'); }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  hold($('btnJump'), 'jump');

  /* ---- virtual stick: touch anywhere on the left half ---- */
  var stick = { id: null, ox: 0, oy: 0, axis: 0 };
  var stickEl = $('stick'), knobEl = $('knob'), padEl = $('pad');

  function stickAt(e) {
    stick.id = e.pointerId;
    stick.ox = e.clientX; stick.oy = e.clientY;
    stick.axis = 0;
    if (stickEl) {
      stickEl.style.left = e.clientX + 'px';
      stickEl.style.top = e.clientY + 'px';
      stickEl.classList.add('on');
      if (padEl) padEl.classList.add('sticking');
    }
    if (knobEl) knobEl.style.transform = 'translate(0,0)';
  }

  function stickMove(e) {
    if (stick.id !== e.pointerId) return;
    var dx = e.clientX - stick.ox;
    var R = 52;
    if (dx > R) dx = R; else if (dx < -R) dx = -R;
    stick.axis = dx / R;
    if (Math.abs(stick.axis) < 0.12) stick.axis = 0;
    if (knobEl) knobEl.style.transform = 'translate(' + dx.toFixed(0) + 'px,0)';
  }

  function stickEnd(e) {
    if (stick.id !== e.pointerId) return;
    stick.id = null; stick.axis = 0;
    if (stickEl) stickEl.classList.remove('on');
    if (padEl) padEl.classList.remove('sticking');
    if (knobEl) knobEl.style.transform = 'translate(0,0)';
  }

  document.addEventListener('pointerdown', function (e) {
    if (phase !== 'play') return;
    if (e.clientX > window.innerWidth * 0.5) return;    /* left half only */
    stickAt(e);
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('pointermove', stickMove, { passive: true });
  document.addEventListener('pointerup', stickEnd, { passive: true });
  document.addEventListener('pointercancel', stickEnd, { passive: true });

  function inputNow() {
    var a = stick.axis + (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (a > 1) a = 1; else if (a < -1) a = -1;
    return { axis: a, jump: keys.jump };
  }

  /* =====================  ui wiring  ===================== */

  $('btnCreate').addEventListener('click', function () {
    UI.menuErr.textContent = '';
    api('/api/create', {}).then(function (s) {
      if (!s || !s.ok) { UI.menuErr.textContent = 'السيرفر مش شغال'; return; }
      room.code = s.code; room.pid = s.pid; room.token = s.token;
      room.index = s.index; myKind = null;
      phase = 'lobby'; renderLobby(); setPhase();
    }).catch(function () { UI.menuErr.textContent = 'مش قادر أوصل للسيرفر'; });
  });

  $('btnJoin').addEventListener('click', joinRoom);
  $('codeInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); joinRoom(); }
  });

  function joinRoom() {
    var code = ($('codeInput').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { UI.menuErr.textContent = 'الكود ٤ حروف'; return; }
    UI.menuErr.textContent = '';
    api('/api/join', { code: code }).then(function (s) {
      if (!s || !s.ok) { UI.menuErr.textContent = (s && s.error === 'no room') ? 'مفيش غرفة بالكود ده' : 'مش قادر أدخل'; return; }
      room.code = s.code; room.pid = s.pid; room.token = s.token;
      room.index = s.index; myKind = null;
      phase = 'lobby'; renderLobby(); setPhase();
    }).catch(function () { UI.menuErr.textContent = 'مش قادر أوصل للسيرفر'; });
  }

  UI.btnStart.addEventListener('click', function () {
    if (!room.code) return;
    api('/api/start', {
      code: room.code, pid: room.pid, token: room.token,
      level: room.level, rules: G.rulesFor()
    }).then(function (s) { if (s && s.ok) sync(); });
  });

  function resetLocal() {
    if (me) G.resetToStart(me, room.index, room.scene);
    remotes = {}; parts = []; acc = 0;
    phase = 'play'; setPhase(); sync();
  }

  UI.btnAgain.addEventListener('click', function () {
    if (!room.code) return;
    var next = room.level + 1;
    api('/api/next', {
      code: room.code, pid: room.pid, token: room.token,
      rules: G.rulesForLevel(next)
    }).then(function (s) { if (s && s.ok) { room.level = s.level; resetLocal(); } });
  });

  var btnSame = $('btnSame');
  if (btnSame) btnSame.addEventListener('click', function () {
    if (!room.code) return;
    api('/api/restart', { code: room.code, pid: room.pid, token: room.token })
      .then(function (s) { if (s && s.ok) resetLocal(); });
  });

  UI.players.addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('.chip') : null;
    if (!chip || chip.getAttribute('data-mine') !== '1') return;
    var cur = myKind || (room.list.filter(function (q) { return q.pid === room.pid; })[0] || {}).kind || 'duck';
    myKind = cur === 'duck' ? 'dog' : 'duck';
    if (me) me.kind = myKind;
    renderLobby();
    sync();
  });

  var hb = $('hintBtn');
  if (hb) hb.addEventListener('click', function () { showHint(8000); });

  window.addEventListener('pagehide', function () {
    if (!room.code) return;
    try {
      fetch(API_BASE + '/api/leave', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: room.code, pid: room.pid, token: room.token })
      });
    } catch (err) {}
  });

  /* =====================  particles  ===================== */

  function puff(x, y, n, color, spread) {
    for (var i = 0; i < n; i++) {
      if (parts.length > 150) break;
      parts.push({
        x: x + (Math.random() - 0.5) * 14, y: y - Math.random() * 4,
        vx: (Math.random() - 0.5) * (spread || 2.2) * 42, vy: -20 - Math.random() * 60,
        life: 0.45 + Math.random() * 0.3, max: 0.75,
        r: 2 + Math.random() * 2.5, color: color || 'rgba(255,255,255,.9)'
      });
    }
  }

  /* per-pal animation state: squash on landing, stretch on take-off, blinks */
  var palFx = {};
  function fxFor(idx) {
    var f = palFx[idx];
    if (!f) f = palFx[idx] = { air: false, sq: 1, blinkT: 1.2 + Math.random() * 3, blink: 0 };
    return f;
  }
  function updatePalFx(dt) {
    for (var k in palFx) {
      var f = palFx[k];
      f.sq += (1 - f.sq) * Math.min(1, dt * 13);
      if (f.blink > 0) f.blink -= dt;
      f.blinkT -= dt;
      if (f.blinkT <= 0) { f.blink = 0.11; f.blinkT = 1.8 + Math.random() * 3.4; }
    }
  }

  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 190 * dt; p.vx *= 0.97;
    }
  }

  /* =====================  level grid  ===================== */

  function openGrid() {
    var box = document.getElementById('gridTiles');
    if (box) {
      box.innerHTML = '';
      for (var i = 0; i < G.LEVELS.length; i++) {
        (function (i) {
          var b = document.createElement('button');
          b.className = 'tile' + (room.cleared && room.cleared[i] ? ' done' : '') +
                        (i === room.level ? ' now' : '');
          if (i % 4 === 0) {
            var head = document.createElement('div');
            head.style.gridColumn = '1 / -1';
            head.style.opacity = '0.65';
            head.style.fontSize = '12px';
            head.style.fontWeight = '800';
            head.style.marginTop = '6px';
            head.textContent = 'مجموعة ' + (Math.floor(i / 4) + 1);
            box.appendChild(head);
          }
          b.innerHTML = '<span>' + (i + 1) + '</span>' +
                        (room.cleared && room.cleared[i] ? '<span class="tick">✓</span>' : '');
          b.addEventListener('click', function () {
            if (!room.host) return;
            api('/api/level', {
              code: room.code, pid: room.pid, token: room.token,
              level: i, rules: G.rulesForLevel(i)
            }).then(function (r) {
              if (r && r.ok) { room.level = r.level; closeGrid(); }
            });
          });
          box.appendChild(b);
        })(i);
      }
    }
    var g = document.getElementById('grid');
    if (g) g.classList.add('on');
    if (phase === 'win') { phase = 'grid'; setPhase(); }
  }

  function closeGrid() {
    var g = document.getElementById('grid');
    if (g) g.classList.remove('on');
    if (phase === 'grid') { phase = 'win'; setPhase(); }
  }

  var gridBtnEl = document.getElementById('gridBtn');
  if (gridBtnEl) gridBtnEl.addEventListener('click', function () {
    if (!room.host) return;
    openGrid();
  });
  var gridCloseEl = document.getElementById('gridClose');
  if (gridCloseEl) gridCloseEl.addEventListener('click', closeGrid);
  var btnGridEl = document.getElementById('btnGrid');
  if (btnGridEl) btnGridEl.addEventListener('click', openGrid);

  /* =====================  eggs  ===================== */

  function ownedEgg() {
    var eggs = L.eggs || [];
    for (var i = 0; i < eggs.length; i++) {
      if (eggOwner[eggs[i].id]) return eggs[i];
    }
    return null;
  }

  /* a fresh level puts the egg back where the level says it starts */
  function resetEggs() {
    eggOwner = {};
    if (me) me.carry = null;
    var base = (G.LEVELS[room.level] || {}).eggs || [];
    (L.eggs || []).forEach(function (e) {
      var src = null;
      for (var i = 0; i < base.length; i++) if (base[i].id === e.id) src = base[i];
      if (!src) return;
      e.x = src.x; e.y = src.y; e.vx = 0; e.vy = 0; e.held = null;
    });
  }

  function throwEgg(e) {
    e.held = null;
    e.vx = (me.face || 1) * 430;
    e.vy = -330;
    me.carry = null;
    puff(e.x + (e.w || 26) / 2, e.y + (e.h || 26) / 2, 6, 'rgba(255,255,255,.9)', 2);
  }

  /* returns true when a throw ate the jump this frame */
  function updateEggs(dt, gate, jumpEdge) {
    var threw = false;
    (L.eggs || []).forEach(function (e) {
      var w = e.w || 26, h = e.h || 26;
      if (e.held === room.index && me) {
        e.x = me.x + me.w / 2 - w / 2 + (me.face || 1) * 10;
        e.y = me.y - h + 6;
        if (jumpEdge) { throwEgg(e); threw = true; }
        return;
      }
      if (e.held === null && !eggOwner[e.id] && me && phase === 'play') {
        var reach = 14;
        if (me.x + me.w > e.x - reach && me.x < e.x + w + reach &&
            me.y + me.h > e.y - reach && me.y < e.y + h + reach) {
          e.held = room.index; e.vx = 0; e.vy = 0;
          eggOwner[e.id] = true; me.carry = e.id;
          puff(e.x + w / 2, e.y + h / 2, 7, 'rgba(255,255,255,.9)', 2.2);
        }
      }
      if (eggOwner[e.id] && e.held === null) G.stepEgg(e, dt, gate);
    });
    return threw;
  }

  /* =====================  loop  ===================== */

  function chainNeighbours() {
    var chain = room.list.slice().sort(function (a, b) { return a.index - b.index; });
    var pos = chain.map(function (q) {
      if (q.pid === room.pid) return { x: me.x + me.w / 2, y: me.y + me.h / 2 };
      var r = remotes[q.pid];
      return r ? { x: r.x + G.PW / 2, y: r.y + G.PH / 2 } : null;
    });
    var at = -1;
    for (var i = 0; i < chain.length; i++) if (chain[i].pid === room.pid) at = i;
    if (at < 0) return [];
    var out = [];
    if (at > 0 && pos[at - 1]) out.push(pos[at - 1]);
    if (at + 1 < pos.length && pos[at + 1]) out.push(pos[at + 1]);
    return out;
  }

  function update(dt) {
    var gate = {};
    for (var gk in room.gates) if (room.gates[gk]) gate[gk] = true;
    if (me) {
      var mine = G.localGates([G.plateOf(me)].filter(Boolean));
      for (var mk in mine) gate[mk] = true;
    }
    if (room.gotKey) {
      (G.LEVEL.gates || []).forEach(function (g) { if (g.key) gate[g.id] = true; });
    }
    (G.LEVEL.gates || []).forEach(function (g) {
      var target = gate[g.id] ? 1 : 0;
      var cur = gateAnim[g.id] || 0;
      cur += (target - cur) * Math.min(1, dt * 11);
      if (Math.abs(target - cur) < 0.004) cur = target;
      gateAnim[g.id] = cur;
    });

    if (phase === 'play' && me) {
      acc += dt;
      var guard = 0;
      var neigh = chainNeighbours();
      var jumpEdge = keys.jump && !jumpPrev;
      jumpPrev = keys.jump;

      /* crates, lifts and eggs first: a pal steps onto whatever is there now */
      var heldPlates = {};
      for (var pk in room.plates) if (room.plates[pk]) heldPlates[pk] = true;
      var live = [{ x: me.x, y: me.y, w: me.w, h: me.h, axis: inputNow().axis }];
      room.list.forEach(function (q) {
        if (q.pid === room.pid) return;
        var r = remotes[q.pid];
        if (r) live.push({
          x: r.x, y: r.y, w: G.PW, h: G.PH,
          axis: (typeof r.axis === 'number' ? r.axis : 0)
        });
      });
      G.updateObjects(dt, live, gate, Date.now() / 1000, heldPlates);
      me.x = live[0].x; me.y = live[0].y;
      var bodies = live.slice(1);
      var threw = updateEggs(dt, gate, jumpEdge);
      var input = inputNow();
      if (threw) input = { axis: input.axis, jump: false };

      while (acc >= G.STEP && guard++ < 8) {
        var wasAir = !me.onGround;
        me.px = me.x; me.py = me.y;
        G.stepPlayer(me, input, G.STEP, gate, bodies);
        G.applyRope(me, neigh, L.rope, gate);
        if (wasAir && me.onGround) puff(me.x + me.w / 2, me.y + me.h, 5, 'rgba(255,255,255,.85)', 1.8);
        acc -= G.STEP;
      }
      var wall = Date.now() / 1000;
      if (G.keyHit(me, room.scene) && !room.gotKey) {
        room.gotKey = true;
        puff(me.x + me.w / 2, me.y + me.h / 2, 14, 'rgba(255,214,120,.95)', 3);
      }
      if (me.fell || G.hazardHit(me, wall)) {
        me.fell = false;
        diedOnce = true;
        G.resetToScene(me, room.scene, room.index);
        puff(me.x + me.w / 2, me.y + me.h, 12, 'rgba(255,255,255,.9)', 2.8);
      }
      if (Math.abs(me.vx) > 150 && me.onGround && Math.random() < dt * 7) {
        puff(me.x + me.w / 2, me.y + me.h, 1, 'rgba(255,255,255,.6)', 1);
      }
    }

    if (me && typeof me.px === 'number') {
      var al = Math.max(0, Math.min(1, acc / G.STEP));
      me.rx = me.px + (me.x - me.px) * al;
      me.ry = me.py + (me.y - me.py) * al;
    }

    updateCamera(dt);

    /* remotes arrive at 10 Hz, so draw them a moment in the past and slide
       between the two packets that straddle that moment. That is what makes
       the other phone look like it is moving instead of teleporting. */
    var renderT = Date.now() / 1000 - 0.12;
    Object.keys(remotes).forEach(function (k) {
      var r = remotes[k];
      if (r.tx === undefined) return;
      var buf = r.buf || [];
      var px = r.x, py = r.y;
      if (buf.length >= 2) {
        var a = buf[0], b = buf[buf.length - 1];
        for (var i = 0; i + 1 < buf.length; i++) {
          if (buf[i].t <= renderT && buf[i + 1].t >= renderT) { a = buf[i]; b = buf[i + 1]; break; }
        }
        if (renderT <= buf[0].t) { px = buf[0].x; py = buf[0].y; }
        else if (renderT >= b.t) {
          /* past the newest packet: run it forward along the last velocity
             for at most a quarter of a second, then stop */
          var vx2 = (b.x - a.x) / Math.max(0.001, b.t - a.t);
          var vy2 = (b.y - a.y) / Math.max(0.001, b.t - a.t);
          var ahead = Math.min(0.25, renderT - b.t);
          px = b.x + vx2 * ahead;
          py = b.y + vy2 * ahead;
        } else {
          var f = (renderT - a.t) / Math.max(0.001, b.t - a.t);
          px = a.x + (b.x - a.x) * f;
          py = a.y + (b.y - a.y) * f;
        }
      } else {
        px = r.tx; py = r.ty;
      }
      /* a snap only when the jump is bigger than any real movement */
      if (Math.abs(px - r.x) > 220 || Math.abs(py - r.y) > 220) { r.x = px; r.y = py; }
      else {
        var k2 = 1 - Math.exp(-24 * dt);
        r.x += (px - r.x) * k2;
        r.y += (py - r.y) * k2;
      }
      var sp = Math.abs(px - r.x) + Math.abs(py - r.y);
      r.anim += dt * (sp > 0.4 ? 7 : 1.6);
    });

    (L.plates || []).forEach(function (pl) {
      var on = !!room.plates[pl.id] || (me && G.plateOf(me) === pl.id);
      if (on && !plateWas[pl.id]) puff(pl.x + pl.w / 2, pl.y - 8, 9, 'rgba(255,255,255,.9)', 2.4);
      plateWas[pl.id] = on;
    });

    if (room.sceneFlash > 0) room.sceneFlash -= dt;
    updatePalFx(dt);
    updateParts(dt);
  }

  function updateCamera(dt) {
    var pts = [];
    if (me) pts.push({ x: me.x + me.w / 2, y: me.y + me.h / 2 });
    Object.keys(remotes).forEach(function (k) {
      var r = remotes[k];
      if (r) pts.push({ x: r.x + G.PW / 2, y: r.y + G.PH / 2 });
    });
    if (!pts.length) return;
    var minX = pts[0].x, maxX = pts[0].x, minY = pts[0].y, maxY = pts[0].y;
    for (var i = 1; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    /* zoom: a pal should be about 1/6 of the screen height, but pull back far
       enough to keep the whole rope and everyone on screen */
    var spanX = (maxX - minX) + 240;
    var want = Math.min(1.55, VW / spanX);
    if (want < 0.8) want = 0.8;
    cam.zoom += (want - cam.zoom) * (1 - Math.exp(-2.8 * dt));

    var lead = 0;
    if (me) lead = Math.max(-110, Math.min(110, me.vx * 0.3));
    var cx = (minX + maxX) / 2 + lead;
    var viewW = VW / cam.zoom, viewH = VH / cam.zoom;
    var tx = cx - viewW / 2;
    /* the floor line stays put: following a jump upward pulled the ground
       out of frame, which made the level look like it had vanished */
    var floorY = L.h;
    (L.solids || []).forEach(function (s2) {
      if (s2.id.indexOf('topWall') === 0 || s2.h <= 40) return;
      if (s2.y > 0 && s2.y < floorY) floorY = s2.y;
    });
    var ty = floorY - viewH * 0.78;
    if (minY < ty + 30) ty = minY - 30;
    var sc = (L.scenes || [])[G.sceneOf(cx)];
    var loX = sc ? sc.x0 : 0, hiX = sc ? sc.x1 : L.w;
    if (hiX - loX < viewW) { var mid2 = (loX + hiX) / 2; loX = mid2 - viewW / 2; hiX = mid2 + viewW / 2; }
    if (tx < loX) tx = loX;
    if (tx > hiX - viewW) tx = hiX - viewW;
    var maxX0 = Math.max(0, L.w - viewW);
    var maxY0 = Math.max(0, L.h - viewH);
    if (tx < 0) tx = 0; else if (tx > maxX0) tx = maxX0;
    if (ty < 0) ty = 0; else if (ty > maxY0) ty = maxY0;
    var k = 1 - Math.exp(-6.5 * dt);
    if (Math.abs(tx - cam.x) > 2) cam.x += (tx - cam.x) * k;
    if (Math.abs(ty - cam.y) > 2) cam.y += (ty - cam.y) * k;
    if (cam.x < 0) cam.x = 0;
    if (cam.x > maxX0) cam.x = maxX0;
    if (cam.y < 0) cam.y = 0;
    if (cam.y > maxY0) cam.y = maxY0;
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastT) lastT = ts;
    var dt = Math.min(0.06, (ts - lastT) / 1000);
    lastT = ts;
    now = ts / 1000;
    update(dt);
    render();
  }

  /* =====================  art helpers  ===================== */

  function rr(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), r); return; }
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= (1 + amt); g *= (1 + amt); b *= (1 + amt); }
    else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  /* =====================  background  ===================== */

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, L.h);
    g.addColorStop(0, C.skyTop);
    g.addColorStop(0.45, C.skyMid);
    g.addColorStop(1, C.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(cam.x * 0.18 - 40, cam.y * 0.25 - 40, VW + 80, VH + 120);

    /* horizon haze so the sky has depth instead of one flat wash */
    var hz = ctx.createLinearGradient(0, 210, 0, 360);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(1, 'rgba(255,252,235,.55)');
    ctx.fillStyle = hz;
    ctx.fillRect(cam.x * 0.18 - 40, 210 - cam.y * 0.25, VW + 80, 160);

    var sx = 790, sy = 104;
    var glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 200);
    glow.addColorStop(0, C.sunGlow);
    glow.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, 200, 0, 6.283); ctx.fill();
    ctx.fillStyle = C.sun;
    ctx.beginPath(); ctx.arc(sx, sy, 42, 0, 6.283); ctx.fill();

    for (var i = 0; i < 6; i++) {
      var cx = ((i * 214 + now * (4 + i * 1.4)) % (L.w + 320)) - 160;
      var cy = 50 + (i % 3) * 42;
      var s = 0.72 + ((i * 7) % 5) * 0.12;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.88 - (i % 3) * 0.09) + ')';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 74 * s, 28 * s, 0, 0, 6.283);
      ctx.ellipse(cx + 54 * s, cy + 10 * s, 46 * s, 21 * s, 0, 0, 6.283);
      ctx.ellipse(cx - 52 * s, cy + 11 * s, 40 * s, 18 * s, 0, 0, 6.283);
      ctx.ellipse(cx + 6 * s, cy - 12 * s, 34 * s, 18 * s, 0, 0, 6.283);
      ctx.fill();
    }
  }

  function hillLayer(baseY, amp, color, phaseShift, speed) {
    var drift = Math.sin(now * (speed || 0.07) + phaseShift) * 10;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cam.x * 0.18 - 60, VH + 40);
    for (var x = cam.x * 0.18 - 60; x <= cam.x * 0.18 + VW + 60; x += 16) {
      var y = baseY - amp * (0.55 + 0.45 * Math.sin((x + drift) * 0.0058 + phaseShift))
                   - amp * 0.35 * Math.sin((x + drift) * 0.0131 + phaseShift * 2.1);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(cam.x * 0.18 + VW + 60, VH + 40);
    ctx.closePath();
    ctx.fill();
  }

  function drawDepth() {
    hillLayer(300, 104, C.hillFar, 0.6, 0.05);
    hillLayer(348, 84, C.hillMid, 2.1, 0.08);
    ctx.fillStyle = C.tree;
    for (var i = 0; i < 11; i++) {
      var x = 34 + i * 96 + Math.sin(i * 2.3) * 22;
      var y = 352 - (i % 3) * 11;
      var h = 26 + (i % 4) * 8;
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + 15, y + 3);
      ctx.lineTo(x - 15, y + 3);
      ctx.closePath();
      ctx.fill();
    }
    hillLayer(398, 56, C.hillNear, 4.2, 0.11);
    hillLayer(438, 34, '#79c294', 1.3, 0.15);
  }

  /* =====================  level  ===================== */

  function drawFloors() {
    var spans = [];
    L.solids.forEach(function (s) {
      if (s.id.indexOf('topWall') === 0) return;
      if (s.h > 40) { spans.push(s); return; }
      /* a floating ledge */
      ctx.fillStyle = '#8a6134';
      rr(s.x, s.y, s.w, s.h, 9); ctx.fill();
      ctx.fillStyle = C.grassDk;
      rr(s.x, s.y, s.w, s.h, 9); ctx.fill();
      ctx.fillStyle = C.grass;
      rr(s.x, s.y, s.w, Math.max(5, s.h - 5), 9); ctx.fill();
      ctx.fillStyle = C.grassLt;
      rr(s.x + 2, s.y, s.w - 4, 4, 3); ctx.fill();
      ctx.fillStyle = C.grassLt;
      for (var tx = s.x + 6; tx < s.x + s.w - 8; tx += 16) {
        var th = 4 + ((tx * 5) % 4);
        ctx.fillRect(tx, s.y - th, 5, th + 2);
      }
      return;
    });

    spans.sort(function (a, b) { return a.x - b.x; });
    spans.forEach(function (s) {
      ctx.fillStyle = C.soil;
      rr(s.x, s.y, s.w, s.h, 10); ctx.fill();
      ctx.fillStyle = C.soilDk;
      ctx.fillRect(s.x + 2, s.y + Math.round(s.h * 0.58), s.w - 4, Math.round(s.h * 0.42) - 2);
      ctx.fillStyle = C.soil;
      for (var bx = s.x + 16; bx < s.x + s.w - 20; bx += 40) {
        ctx.fillRect(bx, s.y + 26 + ((bx / 40) % 2) * 12, 16, 8);
        ctx.fillRect(bx + 8, s.y + 44 - ((bx / 40) % 2) * 10, 12, 7);
      }
      ctx.fillStyle = C.grassDk;
      rr(s.x, s.y - 2, s.w, 26, 11); ctx.fill();
      ctx.fillStyle = C.grass;
      rr(s.x, s.y - 2, s.w, 20, 11); ctx.fill();
      ctx.fillStyle = C.grassLt;
      rr(s.x + 3, s.y - 2, s.w - 6, 8, 7); ctx.fill();
      ctx.fillStyle = 'rgba(58,40,24,.28)';
      for (var sx2 = s.x + 12; sx2 < s.x + s.w - 12; sx2 += 33) {
        var sy2 = s.y + 34 + ((sx2 * 17) % 22);
        ctx.fillRect(sx2, sy2, 6, 4);
        ctx.fillRect(sx2 + 3, sy2 - 3, 4, 3);
      }
      ctx.fillStyle = C.grassLt;
      for (var tx = s.x + 8; tx < s.x + s.w - 6; tx += 18) {
        var th = 4 + ((tx * 5) % 4);
        ctx.fillRect(tx, s.y - 2 - th, 6, th + 2);
      }
    });

    /* the holes between the floor pieces */
    for (var i = 0; i + 1 < spans.length; i++) {
      var gx = spans[i].x + spans[i].w;
      var gw = spans[i + 1].x - gx;
      if (gw <= 0) continue;
      var gy2 = spans[i].y;
      /* a pit should read as a hole, not as a block of stone */
      var hg = ctx.createLinearGradient(0, gy2, 0, gy2 + Math.min(170, L.h - gy2));
      hg.addColorStop(0, '#2b2440');
      hg.addColorStop(0.55, '#1c1730');
      hg.addColorStop(1, '#131020');
      ctx.fillStyle = hg;
      ctx.fillRect(gx, gy2, gw, L.h - gy2);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(gx, gy2, gw, 5);
      ctx.fillStyle = C.soilDk;
      ctx.fillRect(gx - 3, gy2, 4, 16);
      ctx.fillRect(gx + gw - 1, gy2, 4, 16);
    }
  }

  function drawWall(s) {
    ctx.fillStyle = C.stone;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = C.stoneDk;
    for (var y = 0; y < s.h; y += 26) {
      ctx.fillRect(s.x, y + 24, s.w, 3);
      ctx.fillRect(s.x + ((y / 26) % 2 ? 18 : 38), y, 3, 24);
    }
    ctx.fillStyle = C.stoneLine;
    ctx.fillRect(s.x, s.h - 6, s.w, 6);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fillRect(s.x, s.y, 4, s.h);
  }

  function drawGate(g, open) {
    ctx.save();
    ctx.translate(0, Math.round(-g.h * open));

    ctx.fillStyle = C.gateDk;
    rr(g.x - 2, g.y, g.w + 4, g.h, 8); ctx.fill();
    ctx.fillStyle = C.gate;
    rr(g.x, g.y, g.w, g.h, 7); ctx.fill();

    ctx.fillStyle = C.gateDk;
    for (var i = 1; i < 4; i++) ctx.fillRect(g.x + (i * g.w / 4) - 4, g.y + 14, 8, g.h - 26);
    ctx.fillStyle = C.gateLt;
    for (var j = 1; j < 4; j++) ctx.fillRect(g.x + (j * g.w / 4) - 4, g.y + 14, 3, g.h - 26);

    ctx.fillStyle = C.gateLt;
    rr(g.x + 3, g.y + 5, g.w - 6, 8, 4); ctx.fill();

    var lit = open > 0.5;
    ctx.fillStyle = lit ? C.plateOn : C.plate;
    ctx.beginPath(); ctx.arc(g.x + g.w / 2, g.y + 36, 7, 0, 6.283); ctx.fill();
    ctx.fillStyle = lit ? C.plateOnDk : C.plateDk;
    ctx.beginPath(); ctx.arc(g.x + g.w / 2, g.y + 36, 3.5, 0, 6.283); ctx.fill();
    ctx.restore();
  }

  function drawPlates() {
    (L.plates || []).forEach(function (pl) {
      var pressed = !!room.plates[pl.id] || (me && G.plateOf(me) === pl.id);
      var lift = pressed ? 5 : 0;
      var top = pl.y - 12 + lift;

      if (pressed) {
        var gl = ctx.createRadialGradient(pl.x + pl.w / 2, pl.y, 6, pl.x + pl.w / 2, pl.y, 74);
        gl.addColorStop(0, 'rgba(126,224,160,.4)');
        gl.addColorStop(1, 'rgba(126,224,160,0)');
        ctx.fillStyle = gl;
        ctx.beginPath(); ctx.arc(pl.x + pl.w / 2, pl.y, 74, 0, 6.283); ctx.fill();
      }

      ctx.fillStyle = 'rgba(90,70,50,.22)';
      rr(pl.x + 2, pl.y - 8, pl.w, 10, 5); ctx.fill();

      ctx.fillStyle = pressed ? C.plateOnDk : C.plateDk;
      rr(pl.x - 2, top + 2, pl.w + 4, 13, 6); ctx.fill();
      ctx.fillStyle = pressed ? C.plateOn : C.plate;
      rr(pl.x, top, pl.w, 12, 6); ctx.fill();

      ctx.fillStyle = pressed ? 'rgba(20,90,50,.5)' : 'rgba(160,110,10,.45)';
      for (var i = 0; i < 3; i++) {
        var ax = pl.x + pl.w / 2 + (i - 1) * 30;
        ctx.fillRect(ax - 4, top + 6, 8, 3);
        ctx.fillRect(ax - 1, top + 3, 3, 3);
      }
    });
  }

  function drawGoal() {
    var g = L.goal;
    ctx.save();
    var zg = ctx.createLinearGradient(0, g.y, 0, g.y + g.h);
    zg.addColorStop(0, 'rgba(255,255,255,0)');
    zg.addColorStop(1, 'rgba(255,255,255,.28)');
    ctx.fillStyle = zg;
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.strokeRect(g.x + 1.5, g.y + 1.5, g.w - 3, g.h - 3);
    ctx.restore();

    var px = g.x + 12;
    ctx.fillStyle = C.pole;
    ctx.fillRect(px - 3, g.y + 4, 6, g.h - 4);
    ctx.fillStyle = 'rgba(120,100,80,.25)';
    ctx.fillRect(px + 1, g.y + 4, 2, g.h - 4);

    var wave = Math.sin(now * 4) * 4;
    ctx.fillStyle = C.flag;
    ctx.beginPath();
    ctx.moveTo(px + 3, g.y + 8);
    ctx.lineTo(px + 50, g.y + 17 + wave);
    ctx.lineTo(px + 3, g.y + 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillRect(px + 12, g.y + 13 + wave * 0.4, 9, 9);
    ctx.fillRect(px + 29, g.y + 17 + wave * 0.7, 9, 9);
  }

  /* =====================  rope  ===================== */

  function ropePath(a, c, b) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
    ctx.stroke();
  }

  function drawRope(a, b, taut) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var slack = Math.max(0, 1 - d / L.rope);
    /* a slack rope hangs in a deep curve; a taut one goes almost straight */
    var sag = slack * slack * 96 + slack * 20;
    var wob = taut > 0.3 ? Math.sin(now * 31) * 3.2 * taut : 0;
    var mx = (a.x + b.x) / 2 + wob, my = (a.y + b.y) / 2 + sag;

    var N = 18, pts = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N, u = 1 - t;
      pts.push({
        x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
        y: u * u * a.y + 2 * u * t * my + t * t * b.y
      });
    }

    ctx.save();
    ctx.lineCap = 'round';
    /* pass 1: the dark body under the whole rope */
    for (var j = 0; j < N; j++) {
      ctx.strokeStyle = '#241f33';
      ctx.lineWidth = 8.6;
      ctx.beginPath(); ctx.moveTo(pts[j].x, pts[j].y); ctx.lineTo(pts[j + 1].x, pts[j + 1].y); ctx.stroke();
    }
    /* pass 2: the fibre itself, thick in the middle and thin at the knots */
    for (var k = 0; k < N; k++) {
      var tm = (k + 0.5) / N;
      var w = 4.6 + Math.sin(tm * Math.PI) * 1.9;
      w *= 1 + 0.1 * taut;
      ctx.strokeStyle = taut > 0.45 ? '#e8a76d' : '#cf9155';
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(pts[k].x, pts[k].y); ctx.lineTo(pts[k + 1].x, pts[k + 1].y); ctx.stroke();
    }
    /* pass 3: the twist, a light band every other segment */
    for (var m = 0; m < N; m += 2) {
      var tn = (m + 0.5) / N;
      var w2 = 4.6 + Math.sin(tn * Math.PI) * 1.9;
      ctx.strokeStyle = taut > 0.45 ? 'rgba(255,226,186,.95)' : 'rgba(240,205,160,.8)';
      ctx.lineWidth = Math.max(1.5, w2 * 0.38);
      ctx.beginPath();
      ctx.moveTo(pts[m].x, pts[m].y - w2 * 0.2);
      ctx.lineTo(pts[m + 1].x, pts[m + 1].y - w2 * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawKnot(x, y, color) {
    ctx.fillStyle = C.ropeDk;
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.283); ctx.fill();
  }

  /* =====================  characters  ===================== */

  function drawPlayer(o, isMe, idx, at) {
    var ox = at ? at.x : o.x, oy = at ? at.y : o.y;
    var cx = Math.round(ox + o.w / 2);
    var bottom = Math.round(oy + o.h);
    var fx = fxFor(idx);
    var frame = o.air ? 0 : Math.floor((o.anim || 0) * 3) % 4;
    var bob = o.air ? -1 : Math.round(Math.sin((o.anim || 0) * 2.1) * 1.2);

    /* stretch on take-off, squash on landing, both spring back to 1 */
    if (o.air && !fx.air) { fx.sq = 1.22; puff(cx, bottom, 4, 'rgba(255,255,255,.8)', 1.5); }
    if (!o.air && fx.air) { fx.sq = 0.74; puff(cx, bottom + 1, 8, 'rgba(255,255,255,.85)', 2.6); }
    fx.air = !!o.air;
    var sq = Math.max(0.62, Math.min(1.34, fx.sq));

    /* the shadow shrinks and fades while the pal is off the ground */
    var lift = o.air ? Math.min(18, 7 + Math.abs(o.vy || 0) * 0.02) : 0;
    ctx.save();
    ctx.globalAlpha = Math.max(0.06, 0.22 - lift * 0.008);
    ctx.fillStyle = shade(o.color, -0.55);
    ctx.beginPath();
    ctx.ellipse(cx, bottom + 2, Math.max(8, o.w * 0.46 - lift * 0.35), Math.max(3, 4.8 - lift * 0.09), 0, 0, 6.283);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, bottom + bob);
    ctx.scale(1 / sq, sq);
    if (window.PPSprites) {
      window.PPSprites.draw(ctx, o.kind, o.color, 0, 0, frame, o.face, { blink: fx.blink > 0 });
    }
    ctx.restore();

    if (isMe) {
      var ay = bottom - o.h - 12 + Math.sin(now * 5) * 2;
      ctx.fillStyle = '#ffcf4d';
      ctx.strokeStyle = 'rgba(120,85,10,.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, ay + 8);
      ctx.lineTo(cx - 6, ay);
      ctx.lineTo(cx + 6, ay);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }

  function drawCheckpoints() {
    (L.scenes || []).forEach(function (sc, i) {
      var here = i === room.scene;
      var x = sc.spawn.x + 4, y = sc.spawn.y + G.PH;
      if (here) {
        ctx.fillStyle = 'rgba(255,209,102,.16)';
        ctx.beginPath();
        ctx.arc(x + 2, y - 28, 46, 0, 6.283);
        ctx.fill();
      }
      ctx.fillStyle = here ? '#ffd166' : 'rgba(255,255,255,.5)';
      ctx.fillRect(x - 2, y - 56, 5, 56);
      ctx.beginPath();
      ctx.moveTo(x + 3, y - 56);
      ctx.lineTo(x + 27, y - 47);
      ctx.lineTo(x + 3, y - 38);
      ctx.closePath();
      ctx.fill();
    });
  }

  function drawSpikes() {
    (L.spikes || []).forEach(function (sp) {
      var n = Math.max(2, Math.round(sp.w / 18));
      var bw = sp.w / n;
      ctx.fillStyle = '#5a5470';
      ctx.fillRect(sp.x, sp.y + sp.h - 5, sp.w, 5);
      for (var i = 0; i < n; i++) {
        var x0 = sp.x + i * bw;
        ctx.fillStyle = '#cfd6e8';
        ctx.beginPath();
        ctx.moveTo(x0 + 1, sp.y + sp.h - 4);
        ctx.lineTo(x0 + bw / 2, sp.y);
        ctx.lineTo(x0 + bw - 1, sp.y + sp.h - 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(70,60,90,.55)';
        ctx.beginPath();
        ctx.moveTo(x0 + bw / 2, sp.y);
        ctx.lineTo(x0 + bw - 1, sp.y + sp.h - 4);
        ctx.lineTo(x0 + bw / 2 + 3, sp.y + sp.h - 4);
        ctx.closePath();
        ctx.fill();
      }
    });
  }

  function drawAnchors() {
    (L.anchors || []).forEach(function (a) {
      ctx.strokeStyle = '#2b2440';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(a.x, 0);
      ctx.lineTo(a.x, a.y - 16);
      ctx.stroke();
      ctx.fillStyle = '#2b2440';
      rr(a.x - 20, a.y - 20, 40, 26, 9); ctx.fill();
      ctx.fillStyle = '#b9a06a';
      ctx.beginPath(); ctx.arc(a.x, a.y - 3, 11, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#2b2440';
      ctx.beginPath(); ctx.arc(a.x, a.y - 3, 4, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.x, a.y - 3, 7.5, 0.6, 2.6); ctx.stroke();
    });
  }

  function drawCrates() {
    (L.crates || []).forEach(function (c) {
      var x = (c.rx === undefined ? c.x : c.rx) + (c.pushing ? Math.sin(now * 24) * 1.3 : 0);
      ctx.save();
      ctx.translate(Math.round(x), Math.round(c.y));
      ctx.fillStyle = 'rgba(40,30,55,.2)';
      rr(-2, c.h - 3, c.w + 4, 9, 6); ctx.fill();
      ctx.fillStyle = C.stoneLine;
      rr(0, 0, c.w, c.h, 10); ctx.fill();
      ctx.fillStyle = C.stone;
      rr(2, 2, c.w - 4, c.h - 4, 9); ctx.fill();
      ctx.fillStyle = C.stoneDk;
      rr(6, 6, c.w - 12, c.h - 12, 7); ctx.fill();
      ctx.fillStyle = C.stone;
      rr(9, 9, c.w - 18, c.h - 18, 6); ctx.fill();
      ctx.fillStyle = C.ink;
      ctx.beginPath(); ctx.arc(c.w * 0.36, c.h * 0.40, 3.4, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(c.w * 0.64, c.h * 0.40, 3.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.beginPath(); ctx.arc(c.w * 0.36 - 1, c.h * 0.40 - 1.2, 1.2, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(c.w * 0.64 - 1, c.h * 0.40 - 1.2, 1.2, 0, 6.283); ctx.fill();
      ctx.restore();
    });
  }

  function drawLifts() {
    (L.lifts || []).forEach(function (lf) {
      var x = (typeof lf._x === 'number' ? lf._x : lf.x);
      var y = (typeof lf._y === 'number' ? lf._y : lf.y);
      ctx.strokeStyle = 'rgba(90,80,110,.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 10, 0); ctx.lineTo(x + 10, y + 8);
      ctx.moveTo(x + lf.w - 10, 0); ctx.lineTo(x + lf.w - 10, y + 8);
      ctx.stroke();
      ctx.fillStyle = '#8a6134';
      rr(x, y, lf.w, lf.h, 8); ctx.fill();
      ctx.fillStyle = C.grassDk;
      rr(x, y, lf.w, Math.max(7, lf.h - 4), 8); ctx.fill();
      ctx.fillStyle = C.grass;
      rr(x, y, lf.w, Math.max(5, lf.h - 8), 8); ctx.fill();
      ctx.fillStyle = C.grassLt;
      rr(x + 2, y, lf.w - 4, 4, 3); ctx.fill();
      ctx.fillStyle = 'rgba(58,40,24,.35)';
      for (var i = 8; i < lf.w - 8; i += 20) ctx.fillRect(x + i, y + Math.max(6, lf.h - 7), 4, 4);
    });
  }

  function drawEggs() {
    (L.eggs || []).forEach(function (e) {
      var w = e.w || 26, h = e.h || 26;
      var rest = (e.held === null && Math.abs(e.vy || 0) < 1 && Math.abs(e.vx || 0) < 1);
      var bob = rest ? Math.sin(now * 3 + e.x * 0.05) * 1.6 : 0;
      ctx.save();
      ctx.translate(e.x + w / 2, e.y + h / 2 + bob);
      ctx.fillStyle = 'rgba(40,30,55,.2)';
      ctx.beginPath(); ctx.ellipse(0, h / 2 - 1, w * 0.38, 4, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#2b2440';
      ctx.beginPath(); ctx.ellipse(0, 1, w / 2, h / 2, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fff6e6';
      ctx.beginPath(); ctx.ellipse(0, 1, w / 2 - 3, h / 2 - 3, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,209,102,.9)';
      ctx.beginPath(); ctx.arc(-4, -3, 2.6, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(4, 4, 2.2, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -7, 1.7, 0, 6.283); ctx.fill();
      ctx.restore();
    });
  }

  /* =====================  light and dark  ===================== */
  var darkCv = null, darkCtx = null;

  /* one phone can be the one that cannot see: it gets a pinprick of light */
  function drawVision() {
    var v = L.vision;
    if (!v) return;
    if (!darkCv) { darkCv = document.createElement('canvas'); darkCtx = darkCv.getContext('2d'); }
    if (darkCv.width !== VW || darkCv.height !== VH) { darkCv.width = VW; darkCv.height = VH; }
    var d = darkCtx;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.clearRect(0, 0, VW, VH);
    d.fillStyle = v.tint || 'rgba(7,9,20,.95)';
    d.fillRect(0, 0, VW, VH);
    d.globalCompositeOperation = 'destination-out';

    function hole(wx, wy, radius) {
      var sx = (wx - cam.x) * cam.zoom, sy = (wy - cam.y) * cam.zoom;
      var r = Math.max(9, radius * cam.zoom);
      var g = d.createRadialGradient(sx, sy, r * 0.42, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.62, 'rgba(0,0,0,.95)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.beginPath(); d.arc(sx, sy, r, 0, 6.283); d.fill();
    }

    var blind = (v.blind || []).indexOf(room.index) >= 0;
    var selfR = blind ? (v.blindR || 36) : (v.selfR || 165);
    if (me) hole(me.x + me.w / 2, me.y + me.h / 2, selfR);
    if (!blind) {
      Object.keys(remotes).forEach(function (k) {
        var r = remotes[k];
        hole(r.x + G.PW / 2, r.y + G.PH / 2, v.palR || 118);
      });
    }
    (v.lamps || []).forEach(function (lp) {
      if (lp.plate && !(room.plates && room.plates[lp.plate])) return;
      hole(lp.x, lp.y, lp.r || 220);
    });

    d.globalCompositeOperation = 'source-over';
    ctx.drawImage(darkCv, 0, 0);
  }

  function drawKeys() {
    var k = (L.keys || [])[room.scene];
    if (!k || room.gotKey) return;
    var bob = Math.sin(now * 2.6) * 3;
    var cx = k.x + k.w / 2, cy = k.y + k.h / 2 + bob;
    var gl = ctx.createRadialGradient(cx, cy, 3, cx, cy, 42);
    gl.addColorStop(0, 'rgba(255,214,120,.5)');
    gl.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(cx, cy, 42, 0, 6.283); ctx.fill();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(now * 1.7) * 0.22);
    ctx.fillStyle = '#2b2440';
    ctx.beginPath(); ctx.arc(-1, -7, 9.5, 0, 6.283); ctx.fill();
    ctx.fillRect(-3, -2, 9, 17);
    ctx.fillRect(0, 9, 9, 5);
    ctx.fillRect(0, 15, 6, 5);
    ctx.fillStyle = '#ffcf4d';
    ctx.beginPath(); ctx.arc(-1, -7, 7.5, 0, 6.283); ctx.fill();
    ctx.fillRect(-1, -1, 5, 15);
    ctx.fillRect(2, 10, 6, 3);
    ctx.fillRect(2, 15, 4, 3);
    ctx.fillStyle = '#2b2440';
    ctx.beginPath(); ctx.arc(-1, -7, 3, 0, 6.283); ctx.fill();
    ctx.restore();
  }

  function drawCrushers() {
    var t = Date.now() / 1000;
    (L.crushers || []).forEach(function (c) {
      var r = G.crusherRect(c, t);
      ctx.strokeStyle = '#6d6480';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(r.x + r.w / 2, 0);
      ctx.lineTo(r.x + r.w / 2, r.y + 4);
      ctx.stroke();
      ctx.fillStyle = '#2b2440';
      rr(r.x - 4, r.y - 4, r.w + 8, r.h + 12, 8); ctx.fill();
      ctx.fillStyle = '#7b7392';
      rr(r.x, r.y, r.w, r.h, 6); ctx.fill();
      ctx.fillStyle = '#918aa8';
      rr(r.x + 4, r.y + 4, r.w - 8, r.h * 0.4, 5); ctx.fill();
    });
  }

  /* tall blades in front of the pals so they sit *in* the grass, not on it */
  function drawForeGrass() {
    var x0 = cam.x - 24, x1 = cam.x + VW / cam.zoom + 24;
    ctx.save();
    ctx.lineCap = 'round';
    L.solids.forEach(function (s) {
      if (s.id.indexOf('topWall') === 0 || s.h <= 40) return;
      var a = Math.max(s.x, x0), b = Math.min(s.x + s.w, x1);
      if (b <= a) return;
      for (var x = Math.floor(a / 12) * 12; x < b; x += 12) {
        var seed = ((x * 7919) % 100) / 100;
        var hh = 9 + seed * 9;
        var sway = Math.sin(now * 1.7 + x * 0.06) * 2.2;
        ctx.strokeStyle = seed > 0.5 ? 'rgba(41,105,58,.85)' : 'rgba(62,144,80,.9)';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(x, s.y + 3);
        ctx.quadraticCurveTo(x + sway * 0.5, s.y - hh * 0.6, x + sway, s.y - hh);
        ctx.stroke();
        if (seed > 0.78) {
          ctx.fillStyle = 'rgba(255,255,255,.55)';
          ctx.fillRect(x + sway - 1, s.y - hh - 2, 2, 2);
        }
      }
    });
    ctx.restore();
  }

  function drawParts() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max)) * 0.9;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - p.r / 2), Math.round(p.y - p.r / 2), Math.round(p.r), Math.round(p.r));
    }
    ctx.globalAlpha = 1;
  }

  function drawConfetti(t) {
    var cols = ['#ff8a5c', '#4fc3f7', '#ffcf4d', '#b48cff', '#7ee0a0'];
    for (var i = 0; i < 70; i++) {
      var x = ((i * 137) % 960);
      var y = ((t * 110 + i * 53) % (L.h + 80)) - 40;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 3 + i);
      ctx.fillStyle = cols[i % 5];
      ctx.fillRect(-4, -6, 8, 12);
      ctx.restore();
    }
  }

  /* =====================  render  ===================== */

  function render() {
    ctx.clearRect(0, 0, VW, VH);
    ctx.save();
    ctx.translate(-cam.x * 0.18, -cam.y * 0.25);
    drawSky();
    drawDepth();
    ctx.restore();

    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    drawFloors();
    (L.gates || []).forEach(function (g) { drawWall({ x: g.x, y: 0, w: g.w, h: g.y }); });
    (L.gates || []).forEach(function (g) { drawGate(g, gateAnim[g.id] || 0); });
    drawPlates();
    drawLifts();
    drawCrates();
    drawEggs();
    drawCheckpoints();
    drawSpikes();
    drawAnchors();
    drawKeys();
    drawCrushers();
    drawGoal();

    var chain = room.list.slice().sort(function (a, b) { return a.index - b.index; });
    var pts = [];
    chain.forEach(function (q) {
      if (q.pid === room.pid) {
        if (me) pts.push({
          x: (me.rx === undefined ? me.x : me.rx) + me.w / 2,
          y: (me.ry === undefined ? me.y : me.ry) + me.h / 2 - 4, idx: me.index
        });
      } else {
        var r = remotes[q.pid];
        if (r) pts.push({ x: r.x + G.PW / 2, y: r.y + G.PH / 2 - 4, idx: q.index, r: r });
      }
    });
    for (var i = 0; i + 1 < pts.length; i++) {
      var taut = me ? (me.taut || 0) : 0;
      drawRope(pts[i], pts[i + 1], taut);
    }

    chain.forEach(function (q) {
      if (q.pid === room.pid) return;
      var r = remotes[q.pid];
      if (!r) return;
      drawPlayer({
        x: r.x, y: r.y, w: G.PW, h: G.PH, face: r.face, color: r.color,
        kind: r.kind, anim: r.anim, air: r.air
      }, false, r.index);
    });
    if (me) drawPlayer(me, true, me.index, { x: me.rx === undefined ? me.x : me.rx, y: me.ry === undefined ? me.y : me.ry });

    for (var k = 0; k < pts.length; k++) {
      drawKnot(pts[k].x, pts[k].y, G.COLORS[pts[k].idx % 4]);
    }

    drawForeGrass();
    drawParts();
    ctx.restore();

    drawVision();

    var vg = ctx.createRadialGradient(VW / 2, VH / 2, VW * 0.32, VW / 2, VH / 2, VW * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(74,63,92,.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VW, VH);

    if (room.sceneFlash > 0) {
      var sc2 = (L.scenes || [])[room.scene];
      var fa = Math.min(1, room.sceneFlash / 0.6);
      ctx.globalAlpha = fa;
      ctx.fillStyle = 'rgba(20,26,44,.55)';
      var label = (sc2 ? sc2.name : '') + '  \u00b7  ' + (room.scene + 1) + '/3';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      var tw = ctx.measureText(label).width + 44;
      rr(VW / 2 - tw / 2, 22, tw, 40, 14); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, VW / 2, 49);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    if (room.won) drawConfetti(now);
  }

  /* =====================  boot  ===================== */

  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var vw = window.innerWidth, vh = window.innerHeight;
    var s = Math.min(vw / VW, vh / VH);
    canvas.style.width = Math.round(VW * s) + 'px';
    canvas.style.height = Math.round(VH * s) + 'px';
    canvas.width = Math.round(VW * dpr);
    canvas.height = Math.round(VH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    checkOrientation();
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('touchmove', function (e) {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {
        /* plain http on the LAN is not a secure origin, so the worker stays off.
           The game plays fine without it; iOS still installs full screen from
           the home screen because of the apple meta tags. */
      });
    });
  }

  setInterval(sync, 100);
  resize();
  setPhase();
  requestAnimationFrame(loop);

  window.__PP = {
    state: function () {
      return {
        phase: phase, code: room.code, pid: room.pid, index: room.index,
        host: room.host, count: room.count, gateOpen: room.gateOpen,
        gates: room.gates, plates: room.plates, level: room.level,
        scene: room.scene, key: room.gotKey, resets: room.resets, deaths: room.deaths, cleared: room.cleared,
        cam: { x: cam.x, y: cam.y, zoom: cam.zoom },
        levelName: G.LEVEL.name, won: room.won, round: room.round,
        remotes: Object.keys(remotes).length,
        me: me ? { x: me.x, y: me.y, onGround: me.onGround, kind: me.kind, face: me.face, taut: me.taut } : null,
        players: room.list.map(function (q) {
          return { pid: q.pid, index: q.index, kind: q.kind, plates: q.plates, goal: q.goal,
                   mic: q.mic, x: q.p ? q.p.x : null, y: q.p ? q.p.y : null };
        })
      };
    },
    keys: keys,
    /* dev helper: put my own player at a scene checkpoint (capture rig only) */
    warp: function (scene) {
      if (!me) return false;
      G.resetToScene(me, scene || 0, room.index);
      return true;
    },
    /* dev helpers: step the room forward for screenshots */
    next: function () {
      return api('/api/next', { code: room.code, pid: room.pid, token: room.token,
        rules: G.rulesForLevel(room.level + 1) })
        .then(function (s) { if (s && s.ok) { room.level = s.level; resetLocal(); } });
    }
  };
})();
