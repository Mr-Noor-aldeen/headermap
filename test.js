/* Run with: node test.js */
const assert = require('assert');
const H = require('./core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    console.error('FAIL ' + name);
    console.error('     ' + err.message);
    process.exitCode = 1;
  }
}

const required = ['Customer Name', 'Email', 'Country', 'Order ID'];
const actual = ['order_id', 'customer_name', 'email', 'country', 'internal_note'];

test('normalises a header to letters and digits', () => {
  assert.strictEqual(H.normalizeHeader('Customer Name'), 'customername');
  assert.strictEqual(H.normalizeHeader('customer_name'), 'customername');
  assert.strictEqual(H.normalizeHeader('  CUSTOMER-NAME  '), 'customername');
});

test('matches headers that differ only in case and punctuation', () => {
  const map = H.suggest(required, actual);
  assert.deepStrictEqual(map, [1, 2, 3, 0]);
});

test('leaves a required column unmapped when nothing fits', () => {
  const map = H.suggest(['Customer Name', 'VAT Number'], ['customer_name']);
  assert.deepStrictEqual(map, [0, -1]);
});

test('falls back to a word in common', () => {
  const map = H.suggest(['Email Address'], ['contact_email']);
  assert.deepStrictEqual(map, [0]);
});

test('never maps the same source column twice', () => {
  const map = H.suggest(['Name', 'Name'], ['name']);
  assert.deepStrictEqual(map, [0, -1]);
});

test('puts the columns in the order the template wants', () => {
  const rows = [actual, ['A-1', 'Ana', 'ana@example.com', 'Spain', 'called twice']];
  const map = H.suggest(required, actual);
  const out = H.reshape(rows, map, required);
  assert.deepStrictEqual(out[0], required);
  assert.deepStrictEqual(out[1], ['Ana', 'ana@example.com', 'Spain', 'A-1']);
});

test('fills a blank where there is no source column', () => {
  const rows = [['customer_name'], ['Ana']];
  const map = H.suggest(['Customer Name', 'VAT Number'], ['customer_name']);
  const out = H.reshape(rows, map, ['Customer Name', 'VAT Number']);
  assert.deepStrictEqual(out[1], ['Ana', '']);
});

test('drops columns the template does not ask for', () => {
  const rows = [['a', 'b', 'c'], ['1', '2', '3']];
  const out = H.reshape(rows, [0], ['a']);
  assert.deepStrictEqual(out[1], ['1']);
});

test('handles a row shorter than the header', () => {
  const rows = [['a', 'b'], ['1']];
  const out = H.reshape(rows, [0, 1], ['a', 'b']);
  assert.deepStrictEqual(out[1], ['1', '']);
});

test('lists what could not be mapped', () => {
  const map = H.suggest(['Customer Name', 'VAT Number'], ['customer_name']);
  assert.deepStrictEqual(H.missing(['Customer Name', 'VAT Number'], map), ['VAT Number']);
});

test('reads a header line typed in by hand', () => {
  assert.deepStrictEqual(H.parseHeaderLine('Customer Name, Email ,Country'), ['Customer Name', 'Email', 'Country']);
});

test('reads a tab separated header line', () => {
  assert.deepStrictEqual(H.parseHeaderLine('a\tb\tc'), ['a', 'b', 'c']);
});

test('spots two required columns pointing at one source column', () => {
  assert.deepStrictEqual(H.duplicateTargets([0, 0, 1]), [0]);
});

test('keeps every row when the map is complete', () => {
  const rows = [actual, ['A-1', 'Ana', 'ana@example.com', 'Spain', ''], ['A-2', 'Ben', 'ben@example.com', 'UK', '']];
  const out = H.reshape(rows, H.suggest(required, actual), required);
  assert.strictEqual(out.length, 3);
});

test('matches Arabic headers that are spelled the same', () => {
  const out = H.suggest(['\u0627\u0644\u0627\u0633\u0645', '\u0627\u0644\u0645\u062F\u064A\u0646\u0629'], ['\u0627\u0644\u0627\u0633\u0645', '\u0627\u0644\u0645\u062F\u064A\u0646\u0629 ']);
  assert.deepStrictEqual(out, [0, 1]);
});

test('matches an Arabic header written with a different alef or ta marbuta', () => {
  const out = H.suggest(['\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A'], ['\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0627\u0644\u0643\u062A\u0631\u0648\u0646\u064A']);
  assert.deepStrictEqual(out, [0]);
});

test('matches an Arabic header on a shared word', () => {
  const out = H.suggest(['\u0627\u0633\u0645 \u0627\u0644\u0639\u0645\u064A\u0644'], ['\u0627\u0644\u0639\u0645\u064A\u0644']);
  assert.deepStrictEqual(out, [0]);
});

test('English headers still match', () => {
  const out = H.suggest(['Name', 'Email'], ['name', 'email address']);
  assert.deepStrictEqual(out, [0, 1]);
});

test('reads a UTF-16 file the way Excel writes one for Arabic', () => {
  const text = '\u0627\u0644\u0627\u0633\u0645';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xFF; bytes[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xFF;
    bytes[3 + i * 2] = code >> 8;
  }
  const out = H.decodeBytes(bytes);
  assert.strictEqual(out.encoding, 'utf-16le');
  assert.strictEqual(out.text, text);
});

test('still guesses Windows-1256 for a page of Arabic bytes', () => {
  const out = H.decodeBytes(new Uint8Array([0xE3, 0xCD, 0xE3, 0xCF]));
  assert.strictEqual(out.encoding, 'windows-1256');
  assert.strictEqual(out.text, '\u0645\u062D\u0645\u062F');
});

console.log('\n' + passed + ' checks passed');
