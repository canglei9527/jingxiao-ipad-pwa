const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function fixture(confirm = () => true) {
  const elements = {};
  const document = {
    getElementById(id) {
      return elements[id] ??= { addEventListener() {}, classList: { add() {}, remove() {} } };
    },
  };
  const env = {
    document, window: { confirm }, clearTimeout() {}, setTimeout() {},
    File, navigator: {}, URL: { createObjectURL(file) { env.file = file; } },
  };
  const code = fs.readFileSync(__dirname + '/app.js', 'utf8');
  vm.runInNewContext(code.replace('  start();',
    '  globalThis.api = { readerPage, act, editedText, exportBook };'), env);
  return { ...env.api, env, el: document.getElementById };
}

test('replace treats punctuation and dollar patterns literally at scale', async () => {
  const { act, el } = fixture();
  el('findText').value = '[.]';
  el('replaceText').value = "$&$$$'$\x60";
  el('editorText').value = '甲[.]'.repeat(50000);
  await act('replace');
  assert.equal(el('editorText').value, ('甲' + el('replaceText').value).repeat(50000));
  assert.match(el('toast').textContent, /50000/);
});

test('cancel leaves text untouched, count does not include overlaps', async () => {
  const { act, el } = fixture(message => {
    assert.match(message, /删除全部 2 处/);
    return false;
  });
  el('findText').value = '甲甲';
  el('replaceText').value = '';
  el('editorText').value = '甲'.repeat(5);
  await act('replace');
  assert.equal(el('editorText').value.length, 5);
  el('findText').value = '';
  await act('replace');
  assert.match(el('toast').textContent, /先输入/);
});

test('page boundaries preserve blank lines, CRLF and supplementary characters', () => {
  const { readerPage } = fixture();
  const prefix = '字'.repeat(2999);
  const text = '\r\n'.repeat(139) + prefix + '𠀀尾\r\n';
  const first = readerPage(text, 0);
  assert.equal(first.pageLines.length, 140);
  assert.equal(first.pageLines.at(-1), prefix);
  assert.equal(first.pageCount, 2);
  assert.deepEqual([...readerPage(text, 3).pageLines], ['𠀀尾', '']);
  assert.equal(readerPage('\n'.repeat(140), 1).pageLines.length, 1);
  assert.equal(readerPage('短', 1).page, 0);
});

test('export keeps UTF-8 text and original newline convention', async () => {
  const { env, editedText, exportBook } = fixture();
  env.document.createElement = () => ({ click() {}, remove() {} });
  env.document.body = { append() {} };
  const book = { title: '测/试', text: '甲\r\n乙' };
  book.text = editedText(book, '甲\n丙');
  exportBook(book);
  assert.equal(env.file.name, '测_试-本机导出.txt');
  assert.equal(await env.file.text(), '甲\r\n丙');
  assert.equal(editedText({ text: 'a\rb\n' }, 'a\nb\n'), 'a\rb\n');
});
