import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestionText } from './questionImport.js';

const CHOICE = `Phần I: Trắc nghiệm
Câu 1: Nội dung câu hỏi?
A. Một
B. Hai
C. Ba
D. Bốn
Đáp án đúng: C
Điểm: 1`;

test('giữ xuống dòng trong nội dung câu hỏi', () => {
  const { questions } = parseQuestionText(
    `Câu 1: Dòng một\nDòng hai\nA. Một\nB. Hai\nC. Ba\nD. Bốn\nĐáp án đúng: A`
  );
  assert.equal(questions.length, 1);
  assert.equal(questions[0].content, 'Dòng một\nDòng hai');
  assert.deepEqual(questions[0].errors, []);
});

test('giữ dòng trống giữa các đoạn', () => {
  const { questions } = parseQuestionText(
    `Câu 1: Đoạn một\n\nĐoạn hai\nA. Một\nB. Hai\nC. Ba\nD. Bốn\nĐáp án đúng: A`
  );
  assert.equal(questions[0].content, 'Đoạn một\n\nĐoạn hai');
});

test('khối mã trong câu hỏi không bị hiểu là đáp án', () => {
  const { questions } = parseQuestionText(
    `Câu 1: Cho đoạn code:\n\`\`\`js\nconst a = 1;\n\nA. Không phải đáp án\nĐáp án đúng: C\n\`\`\`\nA. Một\nB. Hai\nC. Ba\nD. Bốn\nĐáp án đúng: C`
  );
  const [question] = questions;
  assert.deepEqual(question.errors, []);
  assert.equal(question.content, 'Cho đoạn code:\n```js\nconst a = 1;\n\nA. Không phải đáp án\nĐáp án đúng: C\n```');
  assert.equal(question.options.length, 4);
  assert.equal(question.options[2], 'Ba');
  assert.equal(question.correctOption, 2);
});

test('vẫn nhận diện câu hỏi nhiều dòng cơ bản', () => {
  const { questions, summary } = parseQuestionText(CHOICE);
  assert.equal(questions.length, 1);
  assert.equal(summary.valid, 1);
});

test('tương thích dòng Chủ đề cũ cho ngân hàng', () => {
  const { questions } = parseQuestionText(
    `Câu 1: Nội dung câu hỏi\nChủ đề: Bài 9\nA. Một\nB. Hai\nC. Ba\nD. Bốn\nĐáp án đúng: A`
  );
  assert.equal(questions[0].topic, 'Bài 9');
  assert.deepEqual(questions[0].errors, []);
});

test('đọc dòng Nhóm thành nhóm câu hỏi', () => {
  const { questions } = parseQuestionText(
    `Câu 1: Nội dung câu hỏi\nNhóm: Bài 9–14\nA. Một\nB. Hai\nC. Ba\nD. Bốn\nĐáp án đúng: A`
  );
  assert.equal(questions[0].topic, 'Bài 9–14');
});

test('file mẫu TXT nhập câu hỏi parse hợp lệ', () => {
  const text = fs.readFileSync(
    new URL('../../../docs/mau-nhap-cau-hoi.txt', import.meta.url),
    'utf8'
  );
  const { questions, summary } = parseQuestionText(text);
  assert.equal(summary.invalid, 0);
  assert.equal(questions.length, 4);
  assert.deepEqual(
    questions.map(question => question.topic),
    ['Bài 9–14', 'Bài 9–14', 'Bài 9–14', 'Bài 1–8']
  );
});
