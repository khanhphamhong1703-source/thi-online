import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeRichText } from './richText.js';

test('giữ nguyên xuống dòng trong văn bản thường', () => {
  assert.deepEqual(tokenizeRichText('Dòng một\nDòng hai'), [
    { type: 'text', value: 'Dòng một\nDòng hai' },
  ]);
});

test('nhận diện đậm, nghiêng, gạch ngang và mã nội dòng', () => {
  const nodes = tokenizeRichText('**đậm** và *nghiêng* ~~bỏ~~ `code`');
  assert.equal(nodes[0].type, 'strong');
  assert.equal(nodes[0].children[0].value, 'đậm');
  assert.equal(nodes[2].type, 'em');
  assert.equal(nodes[2].children[0].value, 'nghiêng');
  assert.equal(nodes[4].type, 'del');
  assert.equal(nodes[6].type, 'code');
  assert.equal(nodes[6].value, 'code');
});

test('đậm lồng công thức toán', () => {
  const [node] = tokenizeRichText('**Cho $x=1$ ngay**');
  assert.equal(node.type, 'strong');
  assert.equal(node.children[0].value, 'Cho ');
  assert.equal(node.children[1].type, 'math');
  assert.equal(node.children[1].expression, 'x=1');
});

test('khối mã giữ nguyên nội dung, kể cả dòng trống và markdown', () => {
  const nodes = tokenizeRichText('Mở đầu\n```js\nconst a = 1;\n\n**không đậm**\n```\nKết thúc');
  assert.deepEqual(nodes[0], { type: 'text', value: 'Mở đầu' });
  assert.equal(nodes[1].type, 'codeblock');
  assert.equal(nodes[1].lang, 'js');
  assert.equal(nodes[1].value, 'const a = 1;\n\n**không đậm**');
  assert.deepEqual(nodes[2], { type: 'text', value: 'Kết thúc' });
});

test('nhận diện công thức $...$, $$...$$, \\(...\\) và \\[...\\]', () => {
  const nodes = tokenizeRichText('$a+b$ $$c$$ \\(d\\) \\[e\\]');
  assert.deepEqual(
    nodes.filter((node) => node.type === 'math').map((node) => [node.expression, node.displayMode]),
    [
      ['a+b', false],
      ['c', true],
      ['d', false],
      ['e', true],
    ]
  );
});

test('ký tự thoát không bị hiểu là markdown', () => {
  assert.deepEqual(tokenizeRichText('\\*không nghiêng\\*'), [
    { type: 'text', value: '*không nghiêng*' },
  ]);
});

test('nhận diện bảng markdown, căn lề và định dạng trong ô', () => {
  const nodes = tokenizeRichText(
    '| Tên | Điểm |\n| :--- | ---: |\n| An | $9$ |\n| Bình | **10** |'
  );
  assert.equal(nodes.length, 1);
  const [table] = nodes;
  assert.equal(table.type, 'table');
  assert.deepEqual(table.align, ['left', 'right']);
  assert.equal(table.header.length, 2);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0][1][0].type, 'math');
  assert.equal(table.rows[1][1][0].type, 'strong');
});

test('ô bảng hỗ trợ thoát dấu gạch đứng', () => {
  const [table] = tokenizeRichText('| A |\n| --- |\n| x \\| y |');
  assert.equal(table.rows[0][0][0].value, 'x | y');
});

test('dòng có dấu | nhưng thiếu dòng phân cách không phải bảng', () => {
  assert.deepEqual(tokenizeRichText('a | b'), [{ type: 'text', value: 'a | b' }]);
});
