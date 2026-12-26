/* Reshaping a table to match a required set of columns. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HEADERMAP = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // An Arabic header used to normalise to an empty string, because everything outside a-z0-9 was
  // dropped - which meant no Arabic column could ever be matched to a template, not even one
  // spelled exactly the same. Arabic letters and Arabic-Indic digits are kept, and the spelling
  // differences that do not change a word (marks, tatweel, alef, ya, ta marbuta) are folded.
  function foldArabic(value) {
    var text = String(value == null ? '' : value);
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\u0640' || (ch >= '\u064B' && ch <= '\u0652') || ch === '\u0670') continue;
      if (ch === '\u0623' || ch === '\u0625' || ch === '\u0622' || ch === '\u0671') ch = '\u0627';
      else if (ch === '\u0649') ch = '\u064A';
      else if (ch === '\u0629') ch = '\u0647';
      out += ch;
    }
    return out;
  }

  function normalizeHeader(value) {
    return foldArabic(String(value == null ? '' : value).toLowerCase())
      .replace(/[^a-z0-9\u0600-\u06FF\u0660-\u0669\u06F0-\u06F9]+/g, '');
  }

  function words(value) {
    return foldArabic(String(value == null ? '' : value).toLowerCase())
      .split(/[^a-z0-9\u0600-\u06FF\u0660-\u0669\u06F0-\u06F9]+/)
      .filter(function (word) { return word !== '' && word.length > 1; });
  }

  /**
   * required: the exact header list the template demands, in order.
   * actual: the header row of the file you have.
   * Returns one entry per required header: the column index to take, or -1.
   */
  function suggest(required, actual) {
    var used = {};
    var map = required.map(function (name) {
      var target = normalizeHeader(name);
      if (!target) return -1;
      for (var i = 0; i < actual.length; i++) {
        if (used[i]) continue;
        if (normalizeHeader(actual[i]) === target) { used[i] = true; return i; }
      }
      return -1;
    });

    map = map.map(function (index, position) {
      if (index !== -1) return index;
      var wanted = words(required[position]);
      if (!wanted.length) return -1;
      var best = -1, bestScore = 0;
      for (var i = 0; i < actual.length; i++) {
        if (used[i]) continue;
        var have = words(actual[i]);
        var score = 0;
        wanted.forEach(function (word) {
          if (have.indexOf(word) !== -1) score += 1;
        });
        if (score > bestScore) { bestScore = score; best = i; }
      }
      if (best !== -1 && bestScore > 0) { used[best] = true; return best; }
      return -1;
    });

    return map;
  }

  function reshape(rows, map, required) {
    var out = [required.slice()];
    for (var r = 1; r < rows.length; r++) {
      var row = [];
      for (var c = 0; c < required.length; c++) {
        var index = map[c];
        var value = index >= 0 && index < rows[r].length ? rows[r][index] : '';
        row.push(value == null ? '' : value);
      }
      out.push(row);
    }
    return out;
  }

  function missing(required, map) {
    var out = [];
    for (var i = 0; i < required.length; i++) {
      if (map[i] === -1) out.push(required[i]);
    }
    return out;
  }

  function duplicateTargets(map) {
    var seen = {}, twice = [];
    map.forEach(function (index) {
      if (index === -1) return;
      if (seen[index]) { if (twice.indexOf(index) === -1) twice.push(index); }
      seen[index] = true;
    });
    return twice;
  }

  function parseHeaderLine(line) {
    return String(line == null ? '' : line)
      .split(/[,\t;]/)
      .map(function (name) { return name.trim().replace(/^"|"$/g, ''); })
      .filter(function (name) { return name !== ''; });
  }

    // Reading the bytes of a file the person dropped in. UTF-8 first, then the two byte order
  // marks that mean UTF-16 - which is what Excel's "Unicode Text" export writes, and the export
  // Arabic speakers reach for because it is the one that keeps Arabic intact. Without this the
  // UTF-16 file falls through to the code-page guess and every character arrives as garbage.
  // Scores a decoding: Arabic letters and ordinary printable text count in its favour,
  // control characters and replacement characters count hard against it.
  function badness(text) {
    var bad = 0, good = 0, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0xFFFD) { bad++; continue; }
      if (c < 0x7F) { good++; continue; }
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0xFB50 && c <= 0xFEFF)) { good += 2; continue; }
      if ((c >= 0x00A0 && c <= 0x024F) || (c >= 0x2000 && c <= 0x206F) || (c >= 0x0600 && c <= 0x065F)) { good++; continue; }
      if (c === 0x20AC || c === 0x2018 || c === 0x2019 || c === 0x201C || c === 0x201D || c === 0x2013 || c === 0x2014) { good++; continue; }
      // Anything else - CJK, Hangul, private use, symbols - is what a single-byte Arabic file
      // turns into when it is read as UTF-16, so it counts against the reading.
      bad += 2;
    }
    return { bad: bad, score: good - bad * 4 };
  }

  function decodeBytes(bytes) {
    var b = bytes || new Uint8Array(0);
    if (!b.length) return { text: '', encoding: 'utf-8' };
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
    }
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
    }
    // No byte order mark. Excel and several ERP exports write UTF-16 without one, and an
    // Arabic file in that shape is mostly ASCII bytes in the low position plus 0x06 in the
    // high one, so a NUL count alone does not catch it and UTF-8 "succeeds" on the noise.
    // Decode every plausible way and keep the one with the fewest control characters.
    var evenNul = 0, oddNul = 0, pairs = 0;
    for (var i = 0; i + 1 < b.length; i += 2) {
      pairs++;
      if (b[i] === 0) evenNul++;
      if (b[i + 1] === 0) oddNul++;
    }
    if (pairs > 4 && oddNul > pairs * 0.6) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16le' };
    if (pairs > 4 && evenNul > pairs * 0.6) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16be' };

    var candidates = [];
    if (pairs > 4 && b.length % 2 === 0) {
      try {
        var le = new TextDecoder('utf-16le').decode(b);
        var sl = badness(le);
        candidates.push({ encoding: 'utf-16le', text: le, bad: sl.bad, score: sl.score });
      } catch (error) { /* ignore */ }
      try {
        var be = new TextDecoder('utf-16be').decode(b);
        var sb = badness(be);
        candidates.push({ encoding: 'utf-16be', text: be, bad: sb.bad, score: sb.score });
      } catch (error) { /* ignore */ }
    }
    var utf8 = null;
    try {
      var u = new TextDecoder('utf-8', { fatal: true }).decode(b);
      var su = badness(u);
      utf8 = { encoding: 'utf-8', text: u, bad: su.bad, score: su.score };
    } catch (error) { /* not UTF-8 */ }
    if (utf8) candidates.push(utf8);

    if (candidates.length) {
      var best = candidates[0];
      for (var k = 1; k < candidates.length; k++) {
        // A UTF-16 reading wins only if it scores strictly better, so ordinary UTF-8 text
        // that happens to be even-length is never pulled into UTF-16 by a tie.
        if (candidates[k].score > best.score) best = candidates[k];
      }
      if (best.bad === 0 || best.encoding === 'utf-8') return { text: best.text, encoding: best.encoding };
      // every reading has control characters: fall through to the legacy single-byte path
    }
    var high = 0, run = 0, longestRun = 0;
    for (var j = 0; j < b.length; j++) {
      if (b[j] < 0x80) { run = 0; continue; }
      high++;
      run++;
      if (run > longestRun) longestRun = run;
    }
    var encoding = high && longestRun >= 2 ? 'windows-1256' : 'windows-1252';
    return { text: new TextDecoder(encoding).decode(b), encoding: encoding };
  }

return {
    normalizeHeader: normalizeHeader,
    words: words,
    suggest: suggest,
    reshape: reshape,
    missing: missing,
    duplicateTargets: duplicateTargets,
    parseHeaderLine: parseHeaderLine,
    decodeBytes: decodeBytes
  };
});
