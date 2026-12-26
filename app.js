(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
    'order_id,customer_name,email,country,internal_note',
    'A-1001,Ana Ruiz,ana@example.com,Spain,called twice',
    'A-1002,Ben Carter,ben@example.com,United Kingdom,wants a receipt',
    'A-1003,Chiara Rossi,chiara@example.com,Italy,'
  ].join('\n');

  var state = {
    required: [],
    rows: null,
    map: [],
    output: null
  };

  function parseRows(text) {
    var source = String(text).replace(/^\uFEFF/, '');
    var firstLine = source.split(/\r?\n/)[0] || '';
    var delimiter = ',';
    var best = 0;
    [',', ';', '\t'].forEach(function (candidate) {
      var count = firstLine.split(candidate).length - 1;
      if (count > best) { best = count; delimiter = candidate; }
    });

    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function toCSV(rows) {
    var lines = rows.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function readRequired(text) {
    var names = HEADERMAP.parseHeaderLine(text.replace(/\n/g, ','));
    state.required = names;
    refresh();
  }

  function refresh() {
    if (!state.required.length || !state.rows) return;
    var actual = state.rows[0].map(function (name) { return String(name); });
    state.map = HEADERMAP.suggest(state.required, actual);
    renderMapping(actual);
    $('mapping-card').classList.remove('hidden');
    $('result').classList.remove('hidden');
    render();
  }

  function renderMapping(actual) {
    var table = $('mapping');
    var html = '<tr><th>Column the template wants</th><th>Column in your file</th><th>State</th></tr>';
    state.required.forEach(function (name, index) {
      var options = '<option value="-1">nothing - leave it blank</option>';
      actual.forEach(function (sourceName, sourceIndex) {
        options += '<option value="' + sourceIndex + '"' + (state.map[index] === sourceIndex ? ' selected' : '') + '>' +
          escapeHtml(sourceName) + '</option>';
      });
      var stateLabel = state.map[index] === -1
        ? '<span class="bad">no match</span>'
        : '<span class="good">mapped</span>';
      html += '<tr>' +
        '<td class="mono">' + escapeHtml(name) + '</td>' +
        '<td><select data-required="' + index + '">' + options + '</select></td>' +
        '<td>' + stateLabel + '</td>' +
        '</tr>';
    });
    table.innerHTML = html;
    table.querySelectorAll('select').forEach(function (select) {
      select.addEventListener('change', function () {
        var index = Number(select.getAttribute('data-required'));
        state.map[index] = Number(select.value);
        render();
      });
    });
  }

  function render() {
    var output = HEADERMAP.reshape(state.rows, state.map, state.required);
    state.output = toCSV(output);

    var mapped = state.map.filter(function (index) { return index !== -1; }).length;
    var missing = HEADERMAP.missing(state.required, state.map);
    var shared = HEADERMAP.duplicateTargets(state.map);

    var parts = [];
    parts.push('<span class="count">' + mapped + '</span> of <span class="count">' + state.required.length + '</span> ' +
      (state.required.length === 1 ? 'column' : 'columns') + ' filled');
    parts.push('<span class="count">' + Math.max(0, output.length - 1) + '</span> ' +
      (output.length - 1 === 1 ? 'row' : 'rows') + ' written');
    if (missing.length) parts.push('<span class="bad">' + missing.length + ' will be blank</span>');
    if (shared.length) parts.push('<span class="bad">one source column is used twice</span>');
    $('summary').innerHTML = parts.join('. ') + '.';

    $('mapping-note').textContent = missing.length
      ? 'These have nothing behind them yet: ' + missing.join(', ') + '. You can point them at a column, or leave them blank.'
      : 'Every column the template asks for has a source.';

    var html = '<tr>' + state.required.map(function (name) { return '<th>' + escapeHtml(name) + '</th>'; }).join('') + '</tr>';
    var limit = Math.min(output.length, 9);
    for (var r = 1; r < limit; r++) {
      html += '<tr>' + output[r].map(function (cell) { return '<td class="mono">' + escapeHtml(cell) + '</td>'; }).join('') + '</tr>';
    }
    $('preview').innerHTML = html;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Reads a file as text. UTF-8 first, and only when the bytes are not valid UTF-8 does it
  // fall back: Windows-1256 when the high bytes look Arabic, Windows-1252 otherwise.
  // Reads a file as text. The sniffing lives in core.js so it can be tested: UTF-8
  // first, then the UTF-16 byte order marks Excel writes, then the code-page guess.
  function readFileText(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = HEADERMAP.decodeBytes(new Uint8Array(reader.result));
      done(result.text, result.encoding);
    };
    reader.readAsArrayBuffer(file);
  }

  function showEncoding(encoding) {
    var note = $('encoding-note');
    if (!note) return;
    if (encoding === 'utf-8') {
      note.textContent = '';
      note.classList.add('hidden');
      return;
    }
    note.textContent = 'Read as ' + encoding + '. If the text looks wrong, save the file as CSV UTF-8 and load it again.';
    note.classList.remove('hidden');
  }

  function loadText(text) {
    var rows = parseRows(String(text));
    if (!rows.length) { alert('That file is empty.'); return; }
    state.rows = rows;
    refresh();
    if (!$('required').value.trim()) {
      $('mapping-card').classList.add('hidden');
      $('result').classList.add('hidden');
      alert('Your file has ' + rows[0].length + ' columns. Now put the header the template wants in the first box.');
      return;
    }
    $('mapping-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function loadFile(file) {
    readFileText(file, function (text, encoding) {
      showEncoding(encoding);
      loadText(text);
    });
  }

  $('paste-toggle').addEventListener('click', function () {
    $('paste-box').classList.toggle('hidden');
    if (!$('paste-box').classList.contains('hidden')) $('paste').focus();
  });

  $('paste-go').addEventListener('click', function () {
    var text = $('paste').value;
    if (!text.trim()) { alert('Paste the CSV first.'); return; }
    loadText(text);
  });

  $('required').addEventListener('input', function () {
    var names = HEADERMAP.parseHeaderLine(this.value.replace(/\n/g, ','));
    if (!names.length) return;
    state.required = names;
    refresh();
  });

  $('template').addEventListener('change', function () {
    if (!this.files || !this.files[0]) return;
    readFileText(this.files[0], function (text, encoding) {
      showEncoding(encoding);
      var rows = parseRows(text);
      if (!rows.length) return;
      var names = rows[0].map(function (name) { return String(name); });
      $('required').value = names.join(', ');
      state.required = names;
      refresh();
    });
  });

  $('drop').addEventListener('click', function () { $('file').click(); });
  $('drop').addEventListener('dragover', function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
  $('drop').addEventListener('dragleave', function () { $('drop').classList.remove('hot'); });
  $('drop').addEventListener('drop', function (e) {
    e.preventDefault();
    $('drop').classList.remove('hot');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });
  $('file').addEventListener('change', function () {
    if (this.files && this.files[0]) loadFile(this.files[0]);
  });

  $('sample').addEventListener('click', function () {
    if (!$('required').value.trim()) {
      $('required').value = 'Customer Name, Email, Country, Order ID';
      state.required = HEADERMAP.parseHeaderLine('Customer Name, Email, Country, Order ID');
    }
    state.rows = parseRows(SAMPLE);
    refresh();
    $('mapping-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('download').addEventListener('click', function () {
    if (!state.output) return;
    var blob = new Blob([state.output], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'template-ready.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });

  $('reset').addEventListener('click', function () {
    state.rows = null;
    state.output = null;
    state.required = [];
    $('required').value = '';
    $('file').value = '';
    $('template').value = '';
    $('paste').value = '';
    $('paste-box').classList.add('hidden');
    $('mapping-card').classList.add('hidden');
    $('result').classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
