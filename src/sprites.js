/* PARK PALS - pixel sprites. Original art, drawn as 12x12 grids.
   Loaded before client.js; also loaded by test/sprites.html for preview. */
(function (global) {
  'use strict';

  var GRID = 12;      /* cells per side */
  var CELL = 4;       /* screen pixels per cell -> a 48x48 pal */

  var BODY = {
    duck: [
      '..DDDDDDDD..',
      '.DBBBBBBBBD.',
      '.DBLBBBBLBD.',
      '.DBKKBBKKBD.',
      '.DBKKBBKKBD.',
      '.DBBBBBBBBD.',
      '.DBLLBBBAAA.',
      '.DBLLBBBAAA.',
      '.DBBBBBBSSD.',
      '.DBBBBBBBBD.',
      '.DDBBBBBBDD.',
      '..AA....AA..'
    ],
    dog: [
      'AA........AA',
      'AADBBBBBBDAA',
      'AADBBBBBBDAA',
      '.DBKKBBKKBD.',
      '.DBKKBBKKBD.',
      '.DBBBBBBBBD.',
      '.DBBBBWWWBD.',
      '.DBBBBWWKBD.',
      '.DBBBBBBBBD.',
      '.DBBBBBBBBD.',
      '.DDBBBBBBDD.',
      '..BB....BB..'
    ]
  };

  var FEET = {
    duck: ['..AA....AA..', '...AA..AA...', '..AA....AA..', '....AAAA....'],
    dog: ['..BB....BB..', '...BB..BB...', '..BB....BB..', '....BBBB....']
  };

  var ACCENT = {
    duck: { A: '#ff9f2e', S: '#d97f12' },
    dog: { A: '#a9764f', W: '#ffe6c9', K: '#3b2a26' }
  };

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= (1 + amt); g *= (1 + amt); b *= (1 + amt); }
    else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  var OUTLINE = '#241f33';
  /* blink: the upper eye row closes to a single lit line */
  var BLINK_ROW = 3, BLINK_TO = '.DBBBBBBBBD.';
  /* the dog's ears shift a cell inward on the up-beat of the walk */
  var EAR_NEUTRAL = 'AA........AA', EAR_FLAP = '.AA......AA.';

  var cache = {};

  function palette(kind, color) {
    var p = { D: shade(color, -0.52), B: color, L: shade(color, 0.34), K: '#33304a', W: '#ffffff' };
    var a = ACCENT[kind] || {};
    for (var k in a) p[k] = a[k];
    return p;
  }

  function make(kind, color, frame, blink) {
    var key = kind + '|' + color + '|' + frame + '|' + (blink ? 'b' : '');
    if (cache[key]) return cache[key];
    var rows = BODY[kind].slice();
    rows[GRID - 1] = FEET[kind][frame % 4];
    if (kind === 'dog' && frame % 2 === 1) rows[0] = EAR_FLAP;
    if (blink) rows[BLINK_ROW] = BLINK_TO;
    var pal = palette(kind, color);
    var c = document.createElement('canvas');
    c.width = GRID; c.height = GRID;
    var g = c.getContext('2d');
    for (var y = 0; y < GRID; y++) {
      var row = rows[y] || '';
      for (var x = 0; x < GRID; x++) {
        var ch = row.charAt(x);
        if (!ch || ch === '.') continue;
        g.fillStyle = pal[ch] || pal.B;
        g.fillRect(x, y, 1, 1);
      }
    }
    cache[key] = c;
    return c;
  }

  /* a flat dark copy of the sprite, stamped around it for a crisp pixel rim */
  function silhouette(kind, color, frame, blink) {
    var key = 'o|' + kind + '|' + color + '|' + frame + '|' + (blink ? 'b' : '');
    if (cache[key]) return cache[key];
    var src = make(kind, color, frame, blink);
    var c = document.createElement('canvas');
    c.width = GRID; c.height = GRID;
    var g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = OUTLINE;
    g.fillRect(0, 0, GRID, GRID);
    cache[key] = c;
    return c;
  }

  /* draw with the feet at (cx centre, y = bottom) */
  function draw(ctx, kind, color, cx, bottom, frame, face, opts) {
    opts = opts || {};
    var blink = !!opts.blink;
    var img = make(kind, color, frame, blink);
    var out = silhouette(kind, color, frame, blink);
    var w = GRID * CELL, h = GRID * CELL;
    var x = Math.round(cx - w / 2);
    var y = Math.round(bottom - h);
    var rim = opts.outline === undefined ? 2 : opts.outline;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if ((face || 1) < 0) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }
    if (rim) {
      ctx.drawImage(out, -rim, 0, w, h);
      ctx.drawImage(out, rim, 0, w, h);
      ctx.drawImage(out, 0, -rim, w, h);
      ctx.drawImage(out, 0, rim, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
  }

  global.PPSprites = { draw: draw, make: make, silhouette: silhouette, GRID: GRID, CELL: CELL, BODY: BODY, FEET: FEET };
})(typeof globalThis !== 'undefined' ? globalThis : this);
