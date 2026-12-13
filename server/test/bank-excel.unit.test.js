const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { buildBankWorkbook, parseBankWorkbook } = require('../src/modules/exams/bank.excel');

const bank = {
  name: 'Toán 12 – Ôn thi',
  subject: 'Toán',
  items: [
    {
      id: 'q1',
      level: 'NB',
      topic: 'Bài 1–8',
      active: true,
      createdAt: new Date('2024-01-01T00:00:00Z'),
      body: {
        section: 'I',
        content: 'Giá trị của $1+1$ là bao nhiêu?',
        options: ['1', '2', '3', '4'],
        correctOption: 1,
        points: 1,
        imageUrl: '',
      },
    },
    {
      id: 'q2',
      level: 'TH',
      topic: 'Bài 9–14',
      active: false,
      createdAt: new Date('2024-01-02T00:00:00Z'),
      body: {
        section: 'II',
        content: 'Xét tính đúng sai của các ý sau.',
        statements: [
          { content: 'Ý một', correct: true },
          { content: 'Ý hai', correct: false },
          { content: 'Ý ba', correct: true },
          { content: 'Ý bốn', correct: false },
        ],
        points: 1,
        imageUrl: '',
      },
    },
    {
      id: 'q3',
      level: 'VD',
      topic: '',
      active: true,
      createdAt: new Date('2024-01-03T00:00:00Z'),
      body: {
        section: 'III',
        content: 'Điền kết quả dạng số thập phân.',
        correctText: '1,5',
        points: 1,
        imageUrl: '',
      },
    },
  ],
};

test('xuất rồi nhập lại giữ nguyên thông tin ngân hàng', async () => {
  const buffer = await buildBankWorkbook(bank);
  const parsed = await parseBankWorkbook(buffer);

  assert.equal(parsed.name, bank.name);
  assert.equal(parsed.subject, bank.subject);
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.duplicates.length, 0);
  assert.deepEqual(
    parsed.items.map((item) => item.body.section),
    ['I', 'II', 'III']
  );

  const choice = parsed.items[0];
  assert.equal(choice.level, 'NB');
  assert.equal(choice.topic, 'Bài 1–8');
  assert.equal(choice.body.correctOption, 1);
  assert.deepEqual(choice.body.options, ['1', '2', '3', '4']);

  const trueFalse = parsed.items[1];
  assert.equal(trueFalse.active, false);
  assert.deepEqual(
    trueFalse.body.statements.map((item) => item.correct),
    [true, false, true, false]
  );

  assert.equal(parsed.items[2].body.correctText, '1,5');
});

test('đọc được file soạn tay bằng cột "Đáp án" chung', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Câu hỏi');
  sheet.addRow(['Phần', 'Mức độ', 'Nội dung', 'Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D', 'Đáp án', 'Nhóm']);
  sheet.addRow(['I', 'Nhận biết', 'Câu một?', 'A1', 'B1', 'C1', 'D1', 'C', 'Nhóm 1']);
  sheet.addRow(['III', 'VDC', 'Câu ba?', '', '', '', '', '2,5', 'Nhóm 2']);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  const parsed = await parseBankWorkbook(buffer);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].body.correctOption, 2);
  assert.equal(parsed.items[0].topic, 'Nhóm 1');
  assert.equal(parsed.items[1].body.correctText, '2,5');
  assert.equal(parsed.items[1].level, 'VDC');
});

test('báo lỗi dòng sai và bỏ qua câu trùng trong cùng file', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Câu hỏi');
  sheet.addRow(['Phần', 'Mức độ', 'Nội dung', 'Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D', 'Đáp án đúng']);
  sheet.addRow(['I', 'NB', 'Câu hợp lệ?', 'A', 'B', 'C', 'D', 'A']);
  sheet.addRow(['I', 'NB', 'Câu hợp lệ?', 'A', 'B', 'C', 'D', 'A']);
  sheet.addRow(['I', 'XX', 'Câu sai mức độ?', 'A', 'B', 'C', 'D', 'A']);
  sheet.addRow(['I', 'NB', 'Câu thiếu đáp án?', 'A', '', 'C', 'D', 'A']);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  const parsed = await parseBankWorkbook(buffer);
  assert.equal(parsed.summary.total, 4);
  assert.equal(parsed.summary.valid, 1);
  assert.equal(parsed.summary.duplicates, 1);
  assert.equal(parsed.summary.invalid, 2);
  assert.match(parsed.errors[0].errors.join(' '), /Mức độ/);
});
