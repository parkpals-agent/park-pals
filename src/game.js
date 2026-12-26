/* PARK PALS - shared game logic: levels, physics, the rope, co-op rules.
   No DOM access, so the same file runs in the browser and under Node for tests.

   A level is plain data:
     plates: [{id, x, y, w, h, mode: 'hold'|'latch'|'all', gate}]
     gates:  [{id, x, y, w, h}]           (also needs a solid above it)
     solids: platforms and walls
   Adding a level is adding an object to LEVELS. Nothing below names a level. */
(function (global) {
  'use strict';

  var PW = 48, PH = 48;

  var LEVELS = [
    /* ---- group 1: the plates. Four short levels, one idea each. ---- */

    /* 1 - take the key, it opens the door. Pit, stone, spikes, press. */
    {
      name: 'المفتاح',
      hint: 'خد المفتاح من على الحجر في النص، والباب هيفتح',
      w: 1720, h: 460, killY: 520, rope: 200,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 120, y: 282 },
      goal: { x: 1580, y: 250, w: 76, h: 80 },
      keys: [{ x: 676, y: 292, w: 22, h: 24, scene: 0 }],
      gates: [{ id: 'g1', x: 1440, y: 190, w: 56, h: 140, key: true, scene: 0 }],
      plates: [],
      spikes: [{ x: 1180, y: 306, w: 90, h: 24 }],
      crushers: [{ x: 1340, y: 60, w: 92, h: 76, travel: 194, period: 2.8, phase: 0 }],
      anchors: [{ x: 595, y: 120 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 560, h: 130 },
        { id: 'stone1', x: 630, y: 330, w: 140, h: 130 },
        { id: 'floorB', x: 830, y: 330, w: 890, h: 130 },
        { id: 'topWall1', x: 1440, y: 0, w: 56, h: 190 }
      ],
      extra: [{ min: 3, solids: [{ id: 'x3ledge', x: 980, y: 250, w: 120, h: 14 }] }]
    },

    /* 2 - one stands on the plate, the other runs; then the far plate
           latches it so the one holding can follow. */
    {
      name: 'الزرار',
      hint: 'واحد يقف على الزرار والتاني يعدي، وبعدها الزرار التاني بيفضل مفتوح',
      w: 1560, h: 460, killY: 520, rope: 220,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1420, y: 250, w: 76, h: 80 },
      keys: [],
      gates: [{ id: 'g1', x: 620, y: 190, w: 56, h: 140, scene: 0 }],
      plates: [
        { id: 'A', x: 260, y: 330, w: 120, h: 10, mode: 'hold', gate: 'g1' },
        { id: 'B', x: 760, y: 330, w: 120, h: 10, mode: 'latch', gate: 'g1' }
      ],
      spikes: [{ x: 1120, y: 306, w: 90, h: 24 }],
      crushers: [],
      anchors: [],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 1560, h: 130 },
        { id: 'topWall1', x: 620, y: 0, w: 56, h: 190 }
      ],
      extra: [{
        min: 3,
        plates: [{ id: 'C', x: 430, y: 330, w: 110, h: 10, mode: 'hold', gate: 'g1' }]
      }]
    },

    /* 3 - everybody on the big plate at the same moment, then run. */
    {
      name: 'كلكوا مع بعض',
      hint: 'كلكوا فوق الزرار الكبير في نفس اللحظة، وبعدها اجروا كلكوا للباب',
      w: 1480, h: 460, killY: 520, rope: 220,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1340, y: 250, w: 76, h: 80 },
      keys: [],
      gates: [{ id: 'g1', x: 760, y: 190, w: 56, h: 140, scene: 0 }],
      plates: [{ id: 'P', x: 220, y: 330, w: 230, h: 10, mode: 'all', gate: 'g1' }],
      spikes: [],
      crushers: [],
      anchors: [],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 640, h: 130 },
        { id: 'stone1', x: 700, y: 330, w: 130, h: 130 },
        { id: 'floorB', x: 890, y: 330, w: 590, h: 130 },
        { id: 'topWall1', x: 760, y: 0, w: 56, h: 190 }
      ],
      extra: [{
        min: 3,
        plates: [{ id: 'P2', x: 450, y: 330, w: 190, h: 10, mode: 'all', gate: 'g1' }]
      }]
    },

    /* 4 - the plate is on a shelf: one stands on a head, the other walks. */
    {
      name: 'الطابق',
      hint: 'واحد يطلع على كتف التاني ويقف على الزرار اللي فوق',
      w: 1440, h: 460, killY: 520, rope: 260,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1300, y: 250, w: 76, h: 80 },
      keys: [],
      gates: [{ id: 'g1', x: 900, y: 190, w: 56, h: 140, scene: 0 }],
      plates: [{ id: 'T', x: 600, y: 180, w: 110, h: 10, mode: 'latch', gate: 'g1' }],
      spikes: [{ x: 1080, y: 306, w: 80, h: 24 }],
      crushers: [],
      anchors: [],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 1440, h: 130 },
        { id: 'shelf', x: 590, y: 180, w: 120, h: 14 },
        { id: 'topWall1', x: 900, y: 0, w: 56, h: 190 }
      ],
      extra: [{ min: 3, solids: [{ id: 'x3ledge', x: 780, y: 250, w: 110, h: 14 }] }]
    },

    /* ---- group 2: الحبل. The rope itself is the puzzle. ---- */

    /* 5 - two pits and a hook: the rope is the only thing that gets you over. */
    {
      name: 'الحبل الأول',
      hint: 'الحبل بينكوا، والخطاف فوق الحفرة. اللي بيقع بيتعلق، والتاني يشدّه',
      w: 1660, h: 460, killY: 520, rope: 210,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1520, y: 250, w: 76, h: 80 },
      keys: [], gates: [], plates: [],
      spikes: [],
      crushers: [],
      anchors: [{ x: 620, y: 110 }, { x: 1000, y: 110 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 560, h: 130 },
        { id: 'stone1', x: 660, y: 330, w: 120, h: 130 },
        { id: 'floorB', x: 940, y: 330, w: 720, h: 130 }
      ]
    },

    /* 6 - a very short rope over narrow stones: nobody moves alone. */
    {
      name: 'حبل قصير',
      hint: 'الحبل قصير جداً. مفيش حد بيتحرك لوحده، اتحركوا مع بعض',
      w: 1500, h: 460, killY: 520, rope: 150,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 100, y: 282 },
      goal: { x: 1360, y: 250, w: 76, h: 80 },
      keys: [], gates: [], plates: [],
      spikes: [{ x: 1080, y: 306, w: 80, h: 24 }],
      crushers: [],
      anchors: [],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 520, h: 130 },
        { id: 'stone1', x: 590, y: 330, w: 110, h: 130 },
        { id: 'floorB', x: 770, y: 330, w: 730, h: 130 }
      ]
    },

    /* 7 - spikes at the bottom of the drop: the hook has to catch you both. */
    {
      name: 'الحبل والخطاف',
      hint: 'الخطاف بيمسك اللي بيقع، بس لازم التاني يشدّه. متسيبوش بعض',
      w: 1700, h: 460, killY: 520, rope: 200,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1560, y: 250, w: 76, h: 80 },
      keys: [], gates: [], plates: [],
      spikes: [{ x: 710, y: 446, w: 160, h: 24 }],
      crushers: [{ x: 1240, y: 60, w: 92, h: 76, travel: 194, period: 2.6, phase: 0.4 }],
      anchors: [{ x: 790, y: 100 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 640, h: 130 },
        { id: 'stone1', x: 700, y: 470, w: 180, h: 60 },
        { id: 'floorB', x: 940, y: 330, w: 760, h: 130 }
      ]
    },

    /* 8 - a long climb where the one in front has to wait for the one behind. */
    {
      name: 'الطلعة',
      hint: 'اللي قدام يستنى اللي ورا، الحبل مش هيسيبه لوحده',
      w: 1580, h: 460, killY: 520, rope: 190,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1440, y: 250, w: 76, h: 80 },
      keys: [], gates: [], plates: [],
      spikes: [{ x: 1060, y: 306, w: 90, h: 24 }],
      crushers: [{ x: 1320, y: 60, w: 92, h: 76, travel: 194, period: 3.0, phase: 0.2 }],
      anchors: [{ x: 840, y: 120 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 480, h: 130 },
        { id: 'step1', x: 520, y: 270, w: 110, h: 14 },
        { id: 'step2', x: 690, y: 220, w: 110, h: 14 },
        { id: 'step3', x: 860, y: 270, w: 110, h: 14 },
        { id: 'floorB', x: 1020, y: 330, w: 560, h: 130 }
      ]
    },

    /* ---- group 3: الزق. The stone is heavier than one pal. ---- */

    /* 9 - a stone that will not budge for one: shove it onto the button. */
    {
      name: 'الحجر على الزرار',
      hint: 'الحجر تقيل، مفيش حد لوحده يزقه. ازقوه كلكوا لحد الزرار',
      w: 1560, h: 460, killY: 520, rope: 240,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1420, y: 250, w: 76, h: 80 },
      keys: [], spikes: [], crushers: [], anchors: [],
      gates: [{ id: 'g1', x: 1000, y: 190, w: 56, h: 140 }],
      plates: [{ id: 'A', x: 780, y: 330, w: 150, h: 10, mode: 'latch', gate: 'g1' }],
      crates: [{ id: 'c1', x: 380, y: 250, w: 80, h: 80, need: 2 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 1560, h: 130 },
        { id: 'topWall1', x: 1000, y: 0, w: 56, h: 190 }
      ],
      extra: [{
        min: 3,
        crates: [{ id: 'c2', x: 140, y: 250, w: 80, h: 80, need: 2 }],
        plates: [{ id: 'B', x: 520, y: 330, w: 150, h: 10, mode: 'latch', gate: 'g1' }]
      }]
    },

    /* 10 - the stone is the step: shove it under the shelf and climb. */
    {
      name: 'السلم',
      hint: 'ازقوا الحجر تحت الحيطة العالية واطلعوا عليه',
      w: 1560, h: 460, killY: 520, rope: 240,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1420, y: 120, w: 76, h: 80 },
      keys: [], spikes: [], crushers: [], anchors: [], gates: [], plates: [],
      crates: [{ id: 'c1', x: 380, y: 250, w: 80, h: 80, need: 2 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 1560, h: 130 },
        { id: 'ledge', x: 820, y: 200, w: 740, h: 16 }
      ],
      extra: [{
        min: 3,
        crates: [{ id: 'c2', x: 150, y: 250, w: 80, h: 80, need: 2 }]
      }]
    },

    /* 11 - the stone fills the trench: a bridge nobody can jump. */
    {
      name: 'الكوبري',
      hint: 'ازقوا الحجر في الحفرة، هو اللي بيعمل الكوبري',
      w: 1620, h: 460, killY: 520, rope: 240,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1480, y: 250, w: 76, h: 80 },
      keys: [], crushers: [], anchors: [], gates: [], plates: [],
      spikes: [{ x: 526, y: 346, w: 148, h: 24 }],
      crates: [{ id: 'c1', x: 380, y: 250, w: 80, h: 80, need: 2 }],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 520, h: 130 },
        { id: 'trench', x: 520, y: 370, w: 160, h: 90 },
        { id: 'floorB', x: 680, y: 330, w: 940, h: 130 }
      ],
      extra: [{
        min: 3,
        crates: [{ id: 'c2', x: 170, y: 250, w: 80, h: 80, need: 2 }]
      }]
    },

    /* 12 - two stones, two doors: the first stone opens the way to the second. */
    {
      name: 'حجرين',
      hint: 'حجر لكل باب. الأول بيفتح الطريق للتاني',
      w: 1960, h: 460, killY: 520, rope: 250,
      spawnL: { x: 60, y: 282 }, spawnR: { x: 110, y: 282 },
      goal: { x: 1800, y: 250, w: 76, h: 80 },
      keys: [], spikes: [], crushers: [], anchors: [],
      gates: [
        { id: 'g1', x: 900, y: 190, w: 56, h: 140 },
        { id: 'g2', x: 1520, y: 190, w: 56, h: 140 }
      ],
      plates: [
        { id: 'A', x: 620, y: 330, w: 140, h: 10, mode: 'latch', gate: 'g1' },
        { id: 'B', x: 1220, y: 330, w: 140, h: 10, mode: 'latch', gate: 'g2' }
      ],
      crates: [
        { id: 'c1', x: 250, y: 250, w: 80, h: 80, need: 2 },
        { id: 'c2', x: 400, y: 250, w: 80, h: 80, need: 2 }
      ],
      solids: [
        { id: 'floorA', x: 0, y: 330, w: 1960, h: 130 },
        { id: 'topWall1', x: 900, y: 0, w: 56, h: 190 },
        { id: 'topWall2', x: 1520, y: 0, w: 56, h: 190 }
      ],
      extra: [{
        min: 4,
        crates: [{ id: 'c3', x: 90, y: 250, w: 80, h: 80, need: 2 }],
        plates: [{ id: 'C', x: 1060, y: 330, w: 140, h: 10, mode: 'latch', gate: 'g2' }]
      }]
    }
  ];

  var levelIndex = 0;
  var LEVEL = LEVELS[0];

  var GRAVITY = 1750, JUMP_V = 640, MAX_V = 260, MAX_FALL = 1000;
  var COYOTE = 0.09, BUFFER = 0.12, STEP = 1 / 60;

  var COLORS = ['#ff8a5c', '#48c9ff', '#ffcf4d', '#b78bff'];
  var KINDS = ['duck', 'dog', 'duck', 'dog'];

  var playerCount = 2;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* levels are authored for two. A third or fourth player gets extra ledges
     and a wider plate rather than a second copy of the level. */
  function buildLevel(i, count) {
    var n = LEVELS.length;
    levelIndex = ((i % n) + n) % n;
    var lv = clone(LEVELS[levelIndex]);
    (lv.extra || []).forEach(function (x) {
      if ((count || 2) < (x.min || 3)) return;
      ['solids', 'plates', 'spikes', 'crates', 'lifts', 'eggs', 'gates', 'keys'].forEach(function (kind) {
        (x[kind] || []).forEach(function (one) {
          lv[kind] = lv[kind] || [];
          lv[kind].push(one);
        });
      });
    });
    LEVEL = lv;
    CACHE = {};
    return LEVEL;
  }

  function setLevel(i) {
    return buildLevel(i, playerCount);
  }

  function setPlayerCount(n) {
    playerCount = Math.max(1, Math.min(4, n || 2));
    buildLevel(levelIndex, playerCount);
    return LEVEL;
  }

  var CACHE = {};
  function staticSolids(gatesOpen) {
    var key = '';
    var gates = LEVEL.gates || [];
    for (var i = 0; i < gates.length; i++) key += (gatesOpen && gatesOpen[gates[i].id]) ? '1' : '0';
    if (CACHE[key]) return CACHE[key];
    var list = LEVEL.solids.slice();
    for (var j = 0; j < gates.length; j++) {
      var g = gates[j];
      if (!(gatesOpen && gatesOpen[g.id])) {
        list.push({ id: g.id, x: g.x, y: g.y, w: g.w, h: g.h, gate: true });
      }
    }
    CACHE[key] = list;
    return list;
  }

  /* crates and lifts are solid too, and they move, so they are added fresh
     every call instead of being baked into the cached static list */
  function objectSolids() {
    var out = [];
    (LEVEL.crates || []).forEach(function (c) {
      out.push({ id: 'crate:' + c.id, x: c.x, y: c.y, w: c.w, h: c.h });
    });
    (LEVEL.lifts || []).forEach(function (lf) {
      out.push({
        id: 'lift:' + lf.id, w: lf.w, h: lf.h,
        x: (typeof lf._x === 'number' ? lf._x : lf.x),
        y: (typeof lf._y === 'number' ? lf._y : lf.y)
      });
    });
    return out;
  }

  function solidsFor(gatesOpen) {
    var base = staticSolids(gatesOpen);
    var live = objectSolids();
    return live.length ? base.concat(live) : base;
  }

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function createPlayer(index, id) {
    var i = index % 4;
    return {
      id: id || ('p' + i), index: i,
      kind: KINDS[i], color: COLORS[i],
      x: LEVEL.spawnL.x + (i % 2) * 54 + Math.floor(i / 2) * 26,
      y: LEVEL.spawnL.y,
      vx: 0, vy: 0, w: PW, h: PH,
      onGround: false, ground: null, face: 1, anim: 0, air: false,
      jumpWas: false, jumpBuf: 0, coyote: 0, squash: 0, taut: 0, safe: null
    };
  }

  function sceneOf(x) {
    var sc = LEVEL.scenes || [];
    for (var i = 0; i < sc.length; i++) {
      if (x >= sc[i].x0 && x < sc[i].x1) return i;
    }
    return x < 0 ? 0 : Math.max(0, sc.length - 1);
  }

  function checkpointFor(scene) {
    var sc = (LEVEL.scenes || [])[scene];
    return (sc && sc.spawn) || LEVEL.spawnL;
  }

  /* the whole gang goes back to the start of the scene you died in */
  function resetToScene(p, scene, index) {
    var sp = checkpointFor(scene);
    var i = (typeof index === 'number' ? index : p.index) % 4;
    p.x = sp.x + (i % 2) * 54 + Math.floor(i / 2) * 26;
    p.y = sp.y;
    p.vx = 0; p.vy = 0; p.onGround = false; p.ground = null;
    p.face = 1; p.squash = 0; p.coyote = 0; p.jumpBuf = 0;
    p.jumpWas = false; p.taut = 0; p.safe = null; p.fell = false;
    return p;
  }

  function keyHit(p, scene) {
    var k = (LEVEL.keys || [])[scene];
    return !!k && overlap(p, k);
  }

  function doorHit(p, scene) {
    var d = (LEVEL.doors || [])[scene];
    return !!d && overlap(p, d);
  }

  /* the press comes down on a cycle everybody can read from the wall clock */
  function crusherRect(c, t) {
    var ph = ((t / (c.period || 2.6)) + (c.phase || 0)) % 1;
    if (ph < 0) ph += 1;
    var k;
    if (ph < 0.28) k = ph / 0.28;
    else if (ph < 0.40) k = 1;
    else k = 1 - (ph - 0.40) / 0.60;
    k = k * k * (3 - 2 * k);
    return { x: c.x, y: c.y + (c.travel || 190) * k, w: c.w, h: c.h };
  }

  function hazardHit(p, t) {
    if (p.y > LEVEL.killY) return true;
    var sp = LEVEL.spikes || [];
    for (var i = 0; i < sp.length; i++) {
      if (overlap(p, sp[i])) return true;
    }
    var cr = LEVEL.crushers || [];
    for (var j = 0; j < cr.length; j++) {
      var r = crusherRect(cr[j], t);
      if (overlap(p, { x: r.x + 6, y: r.y + 8, w: r.w - 12, h: r.h - 8 })) return true;
    }
    return false;
  }

  /* a wipe costs a second: put them back on the last ground they stood on */
  function respawn(p) {
    var sp = p.safe || LEVEL.spawnL;
    p.x = sp.x; p.y = sp.y; p.vx = 0; p.vy = 0;
    p.onGround = false; p.ground = null; p.coyote = 0; p.jumpBuf = 0;
  }

  function resetToStart(p, index, scene) {
    var i = (typeof index === 'number' ? index : p.index) % 4;
    if (typeof scene === 'number') return resetToScene(p, scene, i);
    p.x = LEVEL.spawnL.x + (i % 2) * 54 + Math.floor(i / 2) * 26;
    p.y = LEVEL.spawnL.y;
    p.vx = 0; p.vy = 0; p.onGround = false; p.ground = null;
    p.face = 1; p.anim = 0; p.squash = 0; p.coyote = 0; p.jumpBuf = 0;
    p.jumpWas = false; p.taut = 0; p.safe = null;
  }

  function moveX(p, dx, solids) {
    if (!dx) return;
    p.x += dx;
    if (p.x < 0) { p.x = 0; if (p.vx < 0) p.vx = 0; }
    if (p.x + p.w > LEVEL.w) { p.x = LEVEL.w - p.w; if (p.vx > 0) p.vx = 0; }
    for (var i = 0; i < solids.length; i++) {
      var s = solids[i];
      if (!overlap(p, s)) continue;
      var fromLeft = (p.x + p.w) - s.x;
      var fromRight = (s.x + s.w) - p.x;
      if (fromLeft <= fromRight) { p.x = s.x - p.w; if (p.vx > 0) p.vx = 0; }
      else { p.x = s.x + s.w; if (p.vx < 0) p.vx = 0; }
    }
  }

  function moveY(p, dy, solids) {
    if (!dy) return;
    p.y += dy;
    p.onGround = false; p.ground = null;
    for (var j = 0; j < solids.length; j++) {
      var t = solids[j];
      if (!overlap(p, t)) continue;
      if (dy >= 0) { p.y = t.y - p.h; p.vy = 0; p.onGround = true; p.ground = t; }
      else { p.y = t.y + t.h; p.vy = 0; }
    }
  }

  function stepPlayer(p, input, dt, gatesOpen, others) {
    if (dt > 0.05) dt = 0.05;
    var solids = solidsFor(gatesOpen);
    var dir = (typeof input.axis === 'number') ? input.axis
            : ((input.right ? 1 : 0) - (input.left ? 1 : 0));
    if (dir > 1) dir = 1; else if (dir < -1) dir = -1;
    var k = 1 - Math.exp(-17 * dt);
    p.vx += (dir * MAX_V - p.vx) * k;
    if (dir !== 0) p.face = dir;

    if (input.jump) {
      if (!p.jumpWas) p.jumpBuf = BUFFER;
    }
    p.jumpWas = !!input.jump;
    if (p.jumpBuf > 0) p.jumpBuf -= dt;

    if (p.jumpBuf > 0 && (p.onGround || p.coyote > 0)) {
      p.vy = -JUMP_V; p.onGround = false; p.ground = null;
      p.coyote = 0; p.jumpBuf = 0; p.squash = 1;
    }
    if (!input.jump && p.vy < -170) p.vy += GRAVITY * 2.1 * dt;
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);

    var wasAir = !p.onGround;
    moveX(p, p.vx * dt, solids);
    moveY(p, p.vy * dt, solids);

    /* stand on a friend's head - the classic boost */
    if (others && others.length && p.vy >= 0) {
      var feet = p.y + p.h;
      for (var oi = 0; oi < others.length; oi++) {
        var o = others[oi];
        if (!o) continue;
        if (p.x + p.w <= o.x + 8 || p.x >= o.x + o.w - 8) continue;
        if (feet >= o.y - 2 && feet <= o.y + 18) {
          p.y = o.y - p.h; p.vy = 0; p.onGround = true;
          p.ground = { id: 'pal', pal: true };
        }
      }
    }

    if (p.onGround) {
      p.coyote = COYOTE;
      if (wasAir) p.squash = Math.min(1, p.squash + 0.7);
      if (p.ground && !p.ground.pal) p.safe = { x: p.x, y: p.y };
    } else {
      p.coyote -= dt;
    }

    p.air = !p.onGround;
    if (p.onGround && Math.abs(p.vx) > 12) p.anim += dt * Math.abs(p.vx) / 34;
    else if (p.onGround) p.anim += dt * 1.6;
    p.squash *= Math.exp(-9 * dt);
    p.taut *= Math.exp(-4 * dt);

    if (p.y > LEVEL.killY) { p.fell = true; respawn(p); }
    return p;
  }

  /* The rope. Each client only ever moves its own player, so both ends of a
     taut rope pull themselves toward the middle and the pair settles at rope
     length. Tension also cancels the outward part of the velocity, so you
     cannot simply run away from your friend. */
  function applyRope(p, others, len, gatesOpen) {
    p.hooked = false;
    var wasTaut = p.wasTaut;
    p.wasTaut = false;
    if (!others || !others.length) { p.taut = 0; return p; }
    len = len || LEVEL.rope;
    var solids = solidsFor(gatesOpen);
    var cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    var wasGround = p.onGround;
    var worst = 0;
    for (var i = 0; i < others.length; i++) {
      var o = others[i];
      if (!o) continue;
      var dx = cx - o.x, dy = cy - o.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= len || d < 0.001) continue;
      var nx = dx / d, ny = dy / d;
      var over = d - len;
      worst = Math.max(worst, Math.max(0, (d / len - 0.88) / 0.12) * 18);
      /* the rope hauls, it does not just block: every frame it drags you
         back toward your friend, so walking away pulls them along with you
         and the pair never separates past the rope */
      var vout = p.vx * nx + p.vy * ny;
      /* the one who is walking keeps most of their step, the one who is
         standing still gets hauled: that is what a rope between two people
         actually does, and it is what makes the drag visible */
      var share = vout > 20 ? 0.16 : 1;
      var pull = Math.min(over, 26) * share;
      moveX(p, -nx * pull, solids);
      moveY(p, -ny * pull, solids);
      if (vout > 0 && share < 1) {
        p.vx -= nx * vout * 0.12;
        p.vy -= ny * vout * 0.12;
      }
      if (!p.wasTaut) p.taut = 1;
      p.wasTaut = true;
      cx = p.x + p.w / 2; cy = p.y + p.h / 2;
    }
    /* the hook: the rope runs over it, so a falling pal hangs instead of
       dropping into the pit. Both ends are held half a rope from the hook. */
    var hooks = LEVEL.anchors || [];
    var floorTop = LEVEL.h;
    (LEVEL.solids || []).forEach(function (s2) {
      if (s2.id.indexOf('topWall') !== 0 && s2.h > 40 && s2.y > 0 && s2.y < floorTop) floorTop = s2.y;
    });
    var mx = (p.x + p.w / 2 + cx) / 2, my = (p.y + p.h / 2 + cy) / 2;
    for (var h = 0; h < hooks.length; h++) {
      var hk = hooks[h];
      /* only a real fall gets caught: never a pal standing on the ground and
         never one who is simply jumping on it */
      if (p.onGround || p.y + p.h <= floorTop + 8) continue;
      if (Math.abs(mx - hk.x) > 190 || Math.abs(my - hk.y) > 300) continue;
      var reach = Math.max(len / 2, 150);
      var ax = (p.x + p.w / 2) - hk.x, ay = (p.y + p.h / 2) - hk.y;
      var ad = Math.sqrt(ax * ax + ay * ay);
      if (ad > reach * 1.7) continue;
      /* the rope runs through the hook, so the fall is slowed to a swing:
         you hang there long enough to step out of the hole, and if you do
         nothing you still drop */
      if (ay > 0) {
        if (p.vy > 55) p.vy = 55;
        p.hooked = true;
        p.taut = Math.max(p.taut, 0.7);
      }
      break;
    }
    if (!wasGround) p.onGround = false;
    p.taut = Math.min(1, worst / 18);
    return p;
  }

  /* =====================  shared objects  =====================
     Crates get pushed, lifts carry, eggs get carried and thrown. No client
     simulates another client's player, so nothing here is simulated twice:
     a crate moves by a rule both phones can work out from what they already
     know (who stands where and which way they lean), a lift moves on the wall
     clock or on a plate the server already judges, and an egg is moved only by
     the client that is holding it. */

  function plateIdsUnder(rect) {
    var out = [];
    var feet = rect.y + rect.h, cx = rect.x + rect.w / 2;
    (LEVEL.plates || []).forEach(function (pl) {
      if (Math.abs(feet - pl.y) < 7 && cx > pl.x + 6 && cx < pl.x + pl.w - 6) out.push(pl.id);
    });
    return out;
  }

  function liftTarget(lf, clock, held) {
    if (lf.mode === 'hold') return (held && held[lf.drive]) ? 1 : 0;
    var per = lf.period || 5;
    var ph = (clock / per + (lf.phase || 0)) % 1;
    if (ph < 0) ph += 1;
    return 0.5 - 0.5 * Math.cos(ph * 6.2831853);
  }

  function updateObjects(dt, bodies, gate, clock, held) {
    var list = bodies || [];

    /* lifts first: a pal standing on one rides it */
    (LEVEL.lifts || []).forEach(function (lf) {
      if (typeof lf._x !== 'number') { lf._x = lf.x; lf._y = lf.y; lf._t = 0; }
      var target = liftTarget(lf, clock, held);
      if (lf.mode === 'hold') {
        lf._t += (target - lf._t) * Math.min(1, dt * (lf.speed || 2.4));
        if (Math.abs(target - lf._t) < 0.003) lf._t = target;
      } else {
        lf._t = target;
      }
      var nx = lf.x + (lf.dx || 0) * lf._t;
      var ny = lf.y + (lf.dy || 0) * lf._t;
      var mx = nx - lf._x, my = ny - lf._y;
      var px = lf._x, py = lf._y;
      lf._x = nx; lf._y = ny;
      if (!mx && !my) return;
      list.forEach(function (b) {
        if (Math.abs((b.y + b.h) - py) > 12) return;
        if (b.x + b.w <= px + 2 || b.x >= px + lf.w - 2) return;
        b.x += mx; b.y += my;
      });
    });

    /* crates: they only budge when enough pals lean on the same side */
    (LEVEL.crates || []).forEach(function (c) {
      if (typeof c.rx !== 'number') c.rx = c.x;
      /* a queue counts: the pal behind the pal on the stone is pushing too */
      function shove(sign) {
        var row = [];
        list.forEach(function (b) {
          if (b.y + b.h <= c.y + 10 || b.y >= c.y + c.h - 4) return;
          if ((b.axis || 0) * sign <= 0.3) return;
          if (sign > 0 && b.x + b.w <= c.x + 8 && b.x + b.w >= c.x - 240) row.push(b);
          if (sign < 0 && b.x >= c.x + c.w - 8 && b.x <= c.x + c.w + 240) row.push(b);
        });
        row.sort(function (a, b2) { return sign > 0 ? b2.x - a.x : a.x - b2.x; });
        var count = 0, edge = sign > 0 ? c.x : c.x + c.w;
        row.forEach(function (b) {
          if (sign > 0 ? (b.x + b.w >= edge - 66) : (b.x <= edge + 66)) {
            count++;
            edge = sign > 0 ? b.x : b.x + b.w;
          }
        });
        return count;
      }
      var pushR = shove(1), pushL = shove(-1);
      var need = c.need || 1;
      var dir = (pushR >= need && pushL === 0) ? 1 : (pushL >= need && pushR === 0) ? -1 : 0;
      c.pushing = dir;
      if (dir) {
        var step = dir * (c.speed || 72) * dt;
        var probe = { x: c.x + step, y: c.y, w: c.w, h: c.h };
        var blocked = probe.x < 0 || probe.x + probe.w > LEVEL.w;
        if (!blocked) (LEVEL.solids || []).forEach(function (sd) { if (overlap(probe, sd)) blocked = true; });
        if (!blocked) (LEVEL.gates || []).forEach(function (g) {
          if (gate && gate[g.id]) return;
          if (overlap(probe, { x: g.x, y: g.y, w: g.w, h: g.h })) blocked = true;
        });
        if (!blocked) {
          c.x += step;
          list.forEach(function (b) {
            if (Math.abs((b.y + b.h) - c.y) < 7 && b.x + b.w > c.x && b.x < c.x + c.w) b.x += step;
          });
        }
      }

      /* nothing under it: a crate drops, which is how one fills a trench */
      var now = solidsFor(gate);
      var feet = c.y + c.h, under = false;
      for (var si = 0; si < now.length; si++) {
        var sd = now[si];
        if (sd.id === 'crate:' + c.id) continue;
        if (c.x + c.w > sd.x + 1 && c.x < sd.x + sd.w - 1 && Math.abs(feet - sd.y) < 3) { under = true; break; }
      }
      if (under) {
        c.vy = 0;
      } else {
        c.vy = Math.min(MAX_FALL, (c.vy || 0) + GRAVITY * dt);
        var ny = c.y + c.vy * dt;
        for (var sj = 0; sj < now.length; sj++) {
          var s2 = now[sj];
          if (s2.id === 'crate:' + c.id) continue;
          if (c.x + c.w > s2.x + 1 && c.x < s2.x + s2.w - 1 &&
              ny + c.h > s2.y && c.y + c.h <= s2.y + 3) { ny = s2.y - c.h; c.vy = 0; break; }
        }
        var fell = ny - c.y;
        c.y = ny;
        if (fell > 0) list.forEach(function (b) {
          if (Math.abs((b.y + b.h) - (c.y - fell)) < 7 && b.x + b.w > c.x && b.x < c.x + c.w) b.y += fell;
        });
      }
      c.rx += (c.x - c.rx) * Math.min(1, dt * 16);
    });

    return LEVEL;
  }

  /* an egg is a small body: carried, thrown, and it comes to rest on the floor */
  function stepEgg(e, dt, gate) {
    if (e.held) return e;
    var solids = solidsFor(gate);
    e.vy = Math.min(MAX_FALL, (e.vy || 0) + GRAVITY * dt);
    var body = { x: e.x, y: e.y, w: e.w || 26, h: e.h || 26, vx: e.vx || 0, vy: e.vy };
    moveX(body, body.vx * dt, solids);
    if (body.x !== e.x + body.vx * dt) e.vx = 0;
    moveY(body, body.vy * dt, solids);
    e.x = body.x; e.y = body.y;
    e.vy = body.vy;
    e.vx *= Math.pow(0.02, dt);            /* it rolls to a stop, never slides */
    if (Math.abs(e.vx) < 4) e.vx = 0;
    if (e.onGround && e.vy === 0 && Math.abs(e.vx) < 4) { e.vx = 0; }
    return e;
  }

  function eggRect(e) { return { x: e.x, y: e.y, w: e.w || 26, h: e.h || 26 }; }

  function cratePlates() {
    var out = [];
    (LEVEL.crates || []).forEach(function (c) {
      plateIdsUnder({ x: c.x, y: c.y, w: c.w, h: c.h }).forEach(function (id) { out.push(id); });
    });
    (LEVEL.eggs || []).forEach(function (e) {
      if (e.held) return;
      plateIdsUnder(eggRect(e)).forEach(function (id) { out.push(id); });
    });
    return out;
  }

  function plateOf(p) {
    if (!p.onGround) return null;
    var feet = p.y + p.h;
    var cx = p.x + p.w / 2;
    var plates = LEVEL.plates || [];
    for (var i = 0; i < plates.length; i++) {
      var pl = plates[i];
      if (Math.abs(feet - pl.y) < 4 && cx > pl.x + 8 && cx < pl.x + pl.w - 8) return pl.id;
    }
    return null;
  }

  function inGoal(p) {
    var g = LEVEL.goal;
    return p.x + p.w > g.x && p.x < g.x + g.w && p.y + p.h > g.y && p.y < g.y + g.h;
  }

  /* what the server needs to judge the switches */
  function plateRule(pl) {
    var out = { mode: pl.mode || 'hold', gate: pl.gate || null };
    if (pl.n) out.n = pl.n;
    if (pl.pair) out.pair = pl.pair;
    return out;
  }

  function rulesForLevel(i) {
    var n = LEVELS.length;
    var lv = LEVELS[((i % n) + n) % n];
    var plates = {}, gates = {};
    (lv.plates || []).forEach(function (pl) {
      plates[pl.id] = plateRule(pl);
      if (pl.gate) {
        (gates[pl.gate] = gates[pl.gate] || []).push(pl.id);
      }
    });
    return { plates: plates, gates: gates };
  }

  /* the rules of the level as it is actually built, extras included */
  function rulesFor() {
    var plates = {}, gates = {};
    (LEVEL.plates || []).forEach(function (pl) {
      plates[pl.id] = plateRule(pl);
      if (pl.gate) (gates[pl.gate] = gates[pl.gate] || []).push(pl.id);
    });
    return { plates: plates, gates: gates };
  }

  /* local guess so your own plate opens the door without waiting for the poll */
  function localGates(heldIds) {
    var out = {};
    (LEVEL.plates || []).forEach(function (pl) {
      var mode = pl.mode || 'hold';
      /* only the plate one pal can hold by themselves: everything else is
         judged by the server, which is the only one that sees all of us */
      if (pl.gate && (mode === 'hold' || mode === 'latch') && heldIds.indexOf(pl.id) >= 0) out[pl.gate] = true;
    });
    return out;
  }

  var API = {
    LEVELS: LEVELS, PW: PW, PH: PH, STEP: STEP, COLORS: COLORS, KINDS: KINDS,
    setLevel: setLevel, setPlayerCount: setPlayerCount,
    playerCount: function () { return playerCount; },
    levelIndex: function () { return levelIndex; },
    createPlayer: createPlayer, stepPlayer: stepPlayer, respawn: respawn, applyRope: applyRope,
    resetToStart: resetToStart, plateOf: plateOf, inGoal: inGoal, solidsFor: solidsFor,
    sceneOf: sceneOf, checkpointFor: checkpointFor, resetToScene: resetToScene,
    keyHit: keyHit, doorHit: doorHit, crusherRect: crusherRect, hazardHit: hazardHit,
    rulesFor: rulesFor, rulesForLevel: rulesForLevel, localGates: localGates,
    updateObjects: updateObjects, stepEgg: stepEgg, eggRect: eggRect,
    plateIdsUnder: plateIdsUnder, cratePlates: cratePlates, objectSolids: objectSolids
  };
  Object.defineProperty(API, 'LEVEL', { get: function () { return LEVEL; } });

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.CatPark = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
