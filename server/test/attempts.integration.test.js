const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { MongoClient } = require('mongodb');
const ExcelJS = require('exceljs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
// Always use a fresh database, never the application's collections.
const uri = new URL(process.env.MONGODB_URI);
const databaseName = `viexam_regression_${process.pid}_${Date.now()}`;
uri.pathname = `/${databaseName}`;
process.env.MONGODB_URI = uri.toString();
process.env.NODE_ENV = 'test';

const prisma = require('../src/config/prisma');
const attempts = require('../src/modules/exams/attempt.service');
const exams = require('../src/modules/exams/exam.service');
const { numberAttempts } = require('../src/modules/exams/attempt-number');
const { buildExportBuffer } = require('../src/modules/exams/exam-result.excel');
const { exportBackup, importBackup, backupSchema } = require('../src/modules/admin-data/admin-backup.service');

let teacher;
let classroom;
let student;
let serial = 0;

before(async () => {
  await prisma.$connect();
  teacher = await prisma.user.create({ data: {
    username: 'regression', fullName: 'Regression', role: 'ADMIN',
    password: '$2b$10$' + 'a'.repeat(53),
  } });
  classroom = await prisma.class.create({ data: { name: 'Regression', teacherId: teacher.id } });
  student = await prisma.student.create({ data: {
    studentCode: 'TEST01', fullName: 'Regression Student', dateOfBirth: new Date('2010-01-01'),
  } });
  await prisma.enrollment.create({ data: { classId: classroom.id, studentId: student.id } });
});

after(async () => {
  await prisma.$disconnect();
  const client = await MongoClient.connect(process.env.MONGODB_URI);
  try {
    assert.equal(client.db().databaseName, databaseName);
    assert(databaseName.startsWith('viexam_regression_'));
    await client.db().dropDatabase();
  } finally {
    await client.close();
  }
});

async function createExam(maxAttempts = 0) {
  return prisma.exam.create({ data: {
    title: 'Regression', subject: 'Test', accessCode: String(++serial).padStart(6, '0'),
    teacherId: teacher.id, classId: classroom.id, classIds: [classroom.id],
    durationMinutes: 60, openAt: new Date(Date.now() - 60000), maxAttempts,
    questions: { create: { content: 'Question', options: ['A', 'B'], correctOption: 0, points: 1, order: 0 } },
  }, include: { questions: true } });
}

function identity(exam) {
  return { accessCode: exam.accessCode, studentCode: student.studentCode };
}

function answer(exam, selectedOption) {
  return [{ questionId: exam.questions[0].id, selectedOption }];
}

const resultsQuery = { page: 1, limit: 10, search: '', status: 'all', sort: 'attemptNumber', dir: 'asc' };

test('deleting an earlier attempt releases a slot and renumbers every output', async () => {
  const exam = await createExam(3);
  const ids = [];
  for (let index = 0; index < 3; index += 1) {
    const view = await attempts.startAttempt(exam.id, identity(exam));
    ids.push(view.attempt.id);
    await attempts.submitAttempt(view.attempt.id, answer(exam, 0));
  }
  await assert.rejects(attempts.startAttempt(exam.id, identity(exam)), { statusCode: 409 });
  await exams.deleteAttempt(exam.id, ids[0], teacher.id);
  const replacement = await attempts.startAttempt(exam.id, identity(exam));
  assert.equal(replacement.attempt.attemptNumber, 3);
  assert.equal((await attempts.getAttemptForStudent(ids[1])).attempt.attemptNumber, 1);
  assert.equal((await exams.getAttemptDetail(exam.id, ids[2], teacher.id)).attempt.attemptNumber, 2);
  const results = await exams.getExamResults(exam.id, teacher.id, resultsQuery);
  assert.deepEqual(results.items.map((row) => row.attemptNumber), [1, 2, 3]);
  const filtered = await exams.getExamResults(exam.id, teacher.id, {
    ...resultsQuery, status: 'SUBMITTED', page: 2, limit: 1,
  });
  assert.equal(filtered.pagination.total, 2);
  assert.equal(filtered.items[0].attemptNumber, 2);
  const normalSort = await exams.getExamResults(exam.id, teacher.id, {
    ...resultsQuery, status: 'SUBMITTED', sort: 'startedAt', dir: 'desc',
  });
  assert.deepEqual(normalSort.items.map((row) => row.attemptNumber), [2, 1]);
  const exported = await buildExportBuffer(exam.id, teacher.id);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(exported.buffer);
  assert.deepEqual([4, 5, 6].map((row) => workbook.worksheets[0].getCell(row, 5).value), [1, 2, 3]);
  const raw = await prisma.examAttempt.findUnique({ where: { id: replacement.attempt.id } });
  assert.equal(Object.hasOwn(raw, 'attemptNumber'), false);
});

test('numbering uses a deterministic ID tie-breaker and separates students and exams', () => {
  const startedAt = new Date();
  const rows = [
    { id: 'c', examId: 'e', studentId: 's', startedAt },
    { id: 'a', examId: 'e', studentId: 's', startedAt },
    { id: 'b', examId: 'e', studentId: 'other', startedAt },
    { id: 'd', examId: 'other', studentId: 's', startedAt },
  ];
  assert.deepEqual(numberAttempts(rows).map((row) => row.attemptNumber), [2, 1, 1, 1]);
});

test('deleting an exam removes its questions and every attempt', async () => {
  const exam = await createExam();
  const view = await attempts.startAttempt(exam.id, identity(exam));
  await attempts.submitAttempt(view.attempt.id, answer(exam, 0));

  const deleted = await exams.deleteExam(exam.id, teacher.id);

  assert.equal(deleted.attemptCount, 1);
  assert.equal(await prisma.exam.findUnique({ where: { id: exam.id } }), null);
  assert.equal(await prisma.question.count({ where: { examId: exam.id } }), 0);
  assert.equal(await prisma.examAttempt.count({ where: { examId: exam.id } }), 0);
});

test('simultaneous starts resume a single attempt, including unlimited attempts', async () => {
  for (const limit of [0, 1]) {
    const exam = await createExam(limit);
    const views = await Promise.all([
      attempts.startAttempt(exam.id, identity(exam)),
      attempts.startAttempt(exam.id, identity(exam)),
    ]);
    assert.equal(views[0].attempt.id, views[1].attempt.id);
    assert.equal(await prisma.examAttempt.count({ where: { examId: exam.id } }), 1);
    await attempts.submitAttempt(views[0].attempt.id, answer(exam, 0));
    if (limit === 0) {
      const next = await attempts.startAttempt(exam.id, identity(exam));
      assert.equal(next.attempt.attemptNumber, 2);
    } else {
      await assert.rejects(attempts.startAttempt(exam.id, identity(exam)), { statusCode: 409 });
    }
  }
});

test('a simultaneous draft save cannot overwrite submitted answers or points', async () => {
  const exam = await createExam();
  for (let index = 0; index < 5; index += 1) {
    const view = await attempts.startAttempt(exam.id, identity(exam));
    await Promise.all([
      attempts.saveAttemptAnswers(view.attempt.id, answer(exam, 1)),
      attempts.submitAttempt(view.attempt.id, answer(exam, 0)),
    ]);
    const stored = await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } });
    assert.equal(stored.status, 'SUBMITTED');
    assert.equal(stored.score, 1);
    assert.deepEqual(stored.answers, answer(exam, 0));
    const late = await attempts.saveAttemptAnswers(view.attempt.id, answer(exam, 1));
    assert.equal(late.alreadySubmitted, true);
  }
});

test('late saves and submissions grade only the stored draft, and deleted sessions return 404', async () => {
  const exam = await createExam();
  for (const action of ['saveAttemptAnswers', 'submitAttempt']) {
    const view = await attempts.startAttempt(exam.id, identity(exam));
    await attempts.saveAttemptAnswers(view.attempt.id, answer(exam, 1));
    await prisma.examAttempt.update({ where: { id: view.attempt.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await attempts[action](view.attempt.id, answer(exam, 0));
    const stored = await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } });
    assert.equal(stored.status, 'AUTO_SUBMITTED');
    assert.equal(stored.score, 0);
    assert.deepEqual(stored.answers, answer(exam, 1));
  }
  const view = await attempts.startAttempt(exam.id, identity(exam));
  await exams.deleteAttempt(exam.id, view.attempt.id, teacher.id);
  for (const action of ['getAttemptForStudent', 'saveAttemptAnswers', 'submitAttempt']) {
    await assert.rejects(attempts[action](view.attempt.id, []), { statusCode: 404 });
  }
});

test('results finalize all 350 expired attempts while leaving active attempts untouched', async () => {
  const exam = await createExam();
  const view = await attempts.startAttempt(exam.id, identity(exam));
  await prisma.examAttempt.createMany({ data: Array.from({ length: 350 }, () => ({
    examId: exam.id, studentId: student.id, status: 'IN_PROGRESS',
    questionOrder: [exam.questions[0].id], answers: answer(exam, 0),
    expiresAt: new Date(Date.now() - 1000),
  })) });
  await exams.getExamResults(exam.id, teacher.id, resultsQuery);
  assert.equal(await prisma.examAttempt.count({ where: { examId: exam.id, status: 'AUTO_SUBMITTED', score: 1 } }), 350);
  assert.equal(await prisma.examAttempt.count({ where: { examId: exam.id, status: 'IN_PROGRESS' } }), 1);
  assert.equal((await attempts.getAttemptForStudent(view.attempt.id)).attempt.status, 'IN_PROGRESS');
  assert.equal(await attempts.finalizeExpiredAttempts({ examId: exam.id }), 0);
  await exams.deleteAttempt(exam.id, view.attempt.id, teacher.id);
  await exams.updateExam(exam.id, teacher.id, {
    ...exam,
    trueFalseScores: [0.1, 0.25, 0.5, 1],
    sectionTitles: { I: '', II: '', III: '' },
    questions: exam.questions.map((question) => ({ ...question, correctOption: 1 })),
  });
  assert.equal((await exams.regradeExamAttempts(exam.id, teacher.id)).regraded, 350);
  assert.equal(await prisma.examAttempt.count({ where: { examId: exam.id, score: 0 } }), 350);
});

test('viewing results keeps active attempts of an exam without a close time', async () => {
  const exam = await prisma.exam.create({
    data: {
      title: 'No close time',
      subject: 'Test',
      accessCode: String(++serial).padStart(6, '0'),
      teacherId: teacher.id,
      classId: classroom.id,
      classIds: [classroom.id],
      durationMinutes: 60,
      openAt: new Date(Date.now() - 60000),
      closeAt: null,
      questions: {
        create: {
          content: 'Question', options: ['A', 'B'], correctOption: 0, points: 1, order: 0,
        },
      },
    },
    include: { questions: true },
  });

  const view = await attempts.startAttempt(exam.id, identity(exam));
  await exams.getExamResults(exam.id, teacher.id, resultsQuery);

  const stored = await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } });
  assert.equal(stored.status, 'IN_PROGRESS');
  await attempts.saveAttemptAnswers(view.attempt.id, answer(exam, 1));
  const afterSave = await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } });
  assert.equal(afterSave.status, 'IN_PROGRESS');

  await exams.deleteExam(exam.id, teacher.id);
});

async function createActiveExam() {
  const exam = await prisma.exam.create({
    data: {
      title: 'Editing guard',
      subject: 'Test',
      accessCode: String(++serial).padStart(6, '0'),
      teacherId: teacher.id,
      classId: classroom.id,
      classIds: [classroom.id],
      durationMinutes: 60,
      openAt: new Date(Date.now() - 60000),
      closeAt: null,
      questions: {
        create: {
          content: 'Question', options: ['A', 'B'], correctOption: 0, points: 1, order: 0,
        },
      },
    },
    include: { questions: true },
  });
  const view = await attempts.startAttempt(exam.id, identity(exam));
  return { exam, view };
}

test('editing exam settings is allowed while students are working', async () => {
  const { exam, view } = await createActiveExam();

  await exams.updateExam(exam.id, teacher.id, {
    ...exam,
    title: 'Đã đổi tên đề',
    durationMinutes: 90,
    trueFalseScores: [0.2, 0.3, 0.6, 1],
    sectionTitles: { I: '', II: '', III: '' },
    questions: exam.questions,
  });

  assert.equal((await exams.getExam(exam.id, teacher.id)).activeAttemptCount, 1);

  const stored = await prisma.exam.findUnique({ where: { id: exam.id } });
  assert.equal(stored.title, 'Đã đổi tên đề');
  assert.equal(stored.durationMinutes, 90);
  assert.deepEqual(stored.trueFalseScores, [0.2, 0.3, 0.6, 1]);
  assert.equal(
    (await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } })).status,
    'IN_PROGRESS'
  );
  assert.equal(
    (await prisma.question.findUnique({ where: { id: exam.questions[0].id } })).content,
    'Question'
  );

  await exams.deleteExam(exam.id, teacher.id);
});

test('editing questions is blocked while students are working', async () => {
  const { exam, view } = await createActiveExam();

  await assert.rejects(
    exams.updateExam(exam.id, teacher.id, {
      ...exam,
      trueFalseScores: [0.1, 0.25, 0.5, 1],
      sectionTitles: { I: '', II: '', III: '' },
      questions: exam.questions.map((question) => ({ ...question, content: 'Đã sửa' })),
    }),
    { statusCode: 409, message: /không thể sửa câu hỏi/ }
  );

  assert.equal(
    (await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } })).status,
    'IN_PROGRESS'
  );
  assert.equal(
    (await prisma.question.findUnique({ where: { id: exam.questions[0].id } })).content,
    'Question'
  );

  await exams.deleteExam(exam.id, teacher.id);
});

test('closing the exam finalizes a stored draft even if expiresAt is later', async () => {
  const exam = await createExam();
  const view = await attempts.startAttempt(exam.id, identity(exam));
  await attempts.saveAttemptAnswers(view.attempt.id, answer(exam, 0));
  await prisma.exam.update({ where: { id: exam.id }, data: { closeAt: new Date(Date.now() - 1000) } });
  const exported = await buildExportBuffer(exam.id, teacher.id);
  assert.equal(exported.attemptCount, 1);
  const stored = await prisma.examAttempt.findUnique({ where: { id: view.attempt.id } });
  assert.equal(stored.status, 'AUTO_SUBMITTED');
  assert.equal(stored.score, 1);
});

test('draws freeze per exam, resume after reconnect, and regrade only affected papers', async () => {
  const bank = require('../src/modules/exams/bank.service');
  const validation = require('../src/modules/exams/exam.validation');
  const source = await bank.save(teacher.id, null, { name: 'Bank', subject: 'Math' });
  const items = validation.bankBatchSchema.parse({ items: [
    ...['First', 'Second'].map(content => ({
      level: 'NB', body: { section: 'I', content, options: ['A','B','C','D'], correctOption: 0, points: 1 },
    })),
    { level: 'TH', body: { section: 'II', content: 'Statements', points: 1,
      statements: ['a','b','c','d'].map(content => ({ content, correct: true })) } },
    { level: 'VD', body: { section: 'III', content: 'Number', points: 1, correctText: '15' } },
  ] }).items;
  await bank.changeItems(teacher.id, source.id, items);
  await assert.rejects(bank.get(student.id, source.id), { statusCode: 404 });
  const payload = validation.createExamSchema.parse({
    title: 'Draw exam', subject: 'Math', durationMinutes: 60, classIds: [classroom.id],
    openAt: new Date(Date.now() - 1000), maxAttempts: 3, shuffleQuestions: true, shuffleOptions: true,
    drawPlan: { bankId: source.id, points: { I: 0.25, III: 0.5 }, rules: [
      { section: 'I', level: 'NB', count: 1 },
      { section: 'II', level: 'TH', count: 1 },
      { section: 'III', level: 'VD', count: 1 },
    ] },
  });
  const shortage = structuredClone(payload);
  shortage.drawPlan.rules[0].count = 3;
  await assert.rejects(exams.createExam(teacher.id, shortage), { statusCode: 409 });
  const exam = await exams.createExam(teacher.id, payload);
  assert.equal(exam.questionCount, 3);
  assert.equal(exam.totalPoints, 1.75);
  const start = () => attempts.startAttempt(exam.id, identity(exam));
  const other = await prisma.student.create({ data: {
    studentCode: 'TEST02', fullName: 'Another student', dateOfBirth: new Date('2010-01-01'),
  } });
  await prisma.enrollment.create({ data: { classId: classroom.id, studentId: other.id } });
  const [first, twin, concurrent] = await Promise.all([
    start(), start(), attempts.startAttempt(exam.id, { ...identity(exam), studentCode: other.studentCode }),
  ]);
  assert.notEqual(first.attempt.id, concurrent.attempt.id);
  assert.deepEqual(concurrent.questions.map(q => q.section), ['I', 'II', 'III']);
  const lookup = await attempts.lookupExamStudent(identity(exam));
  assert.equal(lookup.exam.questionCount, 3);
  assert.equal(lookup.exam.totalPoints, 1.75);
  assert.equal(lookup.exam.questions, undefined);
  assert.equal(lookup.exam.drawPlan, undefined);
  assert.equal((await exams.listExams(teacher.id, { page: 1, limit: 10 })).items.find(e => e.id === exam.id).questionCount, 3);
  await assert.rejects(exams.updateExam(exam.id, teacher.id, payload), { statusCode: 409 });
  assert.deepEqual(first.questions, twin.questions);
  assert.deepEqual(first.questions.map(q => q.section), ['I','II','III']);
  assert.doesNotMatch(JSON.stringify(first.questions), /correct/i);
  assert.equal(first.exam.questionCount, 3);
  const [choice, statements, number] = first.questions;
  const answers = [
    { questionId: choice.id, selectedOption: 1 },
    { questionId: statements.id, statementAnswers: [true, true, true, false] },
    { questionId: number.id, textAnswer: '15' },
  ];
  await attempts.saveAttemptAnswers(first.attempt.id, answers);
  const frozen = await exams.getExam(exam.id, teacher.id, true);
  assert.equal(frozen.questions.length, 4);
  const key = frozen.questions.find(q => q.id === choice.id);
  await bank.changeItems(teacher.id, source.id, [], key.sourceId);
  const resumed = await start();
  assert.deepEqual(resumed.questions, first.questions);
  assert.deepEqual(resumed.answers, answers);
  assert.equal(+resumed.attempt.expiresAt, +first.attempt.expiresAt);
  assert.equal((await attempts.submitAttempt(first.attempt.id, answers)).attempt.score, 1);
  const second = await start();
  assert.notEqual(second.questions[0].id, choice.id);
  await attempts.submitAttempt(second.attempt.id, []);
  await bank.correct(teacher.id, exam.id, { questionId: key.id, updatedAt: key.updatedAt, correctOption: 1 });
  assert.equal(await attempts.regradeExamAttempts(exam.id, key.id), 1);
  const detail = await exams.getAttemptDetail(exam.id, first.attempt.id, teacher.id);
  assert.equal(detail.attempt.score, 1.25);
  assert.equal(detail.questions[0].earnedPoints, 0.25);
  const third = await start();
  const numberKey = frozen.questions.find(q => q.id === number.id);
  await bank.correct(teacher.id, exam.id, {
    questionId: number.id, updatedAt: numberKey.updatedAt, correctText: '16', updateBank: true,
  });
  assert.deepEqual((await start()).questions, third.questions);
  const result = await attempts.submitAttempt(third.attempt.id, [{ questionId: number.id, textAnswer: '16' }]);
  assert.equal(result.attempt.score, 0.5);
  assert.equal((await bank.get(teacher.id, source.id)).items.find(q => q.id === numberKey.sourceId).body.correctText, '16');
  await bank.correct(teacher.id, exam.id, {
    questionId: statements.id, updatedAt: frozen.questions.find(q => q.id === statements.id).updatedAt,
    fullCredit: true,
  });
  assert.equal(await attempts.regradeExamAttempts(exam.id), 3);
  assert.equal((await exams.getAttemptDetail(exam.id, second.attempt.id, teacher.id)).attempt.score, 1);
  const backup = backupSchema.parse(await exportBackup());
  assert.equal(backup.data.bankQuestions.length, 3);
  assert.equal(backup.data.exams.find(e => e.id === exam.id).keyHistory.length, 3);
  await importBackup({
    buffer: Buffer.from(JSON.stringify(backup)), mode: 'replace', confirmReplace: true, currentAdminId: teacher.id,
  });
  const restored = await attempts.getAttemptForStudent(concurrent.attempt.id);
  assert.deepEqual(restored.questions, concurrent.questions);
  assert.equal((await bank.get(teacher.id, source.id)).items.length, 3);
});

test('backups accept legacy attempt numbers but no longer persist them', async () => {
  const backup = await exportBackup();
  for (const attempt of backup.data.examAttempts) {
    assert.equal(Object.hasOwn(attempt, 'attemptNumber'), false);
    attempt.attemptNumber = 1;
  }
  const parsed = backupSchema.parse(backup);
  assert(parsed.data.examAttempts.every((attempt) => !Object.hasOwn(attempt, 'attemptNumber')));
});

test('draws by topic groups with separate quotas and keeps topics on the frozen pool', async () => {
  const bank = require('../src/modules/exams/bank.service');
  const validation = require('../src/modules/exams/exam.validation');
  const source = await bank.save(teacher.id, null, { name: 'Grouped bank', subject: 'SQL' });
  const items = validation.bankBatchSchema.parse({
    items: [
      ...['A', 'B'].map(content => ({
        level: 'NB',
        topic: 'Bài 9',
        body: {
          section: 'I',
          content: 'Bài 9 ' + content,
          options: ['A', 'B', 'C', 'D'],
          correctOption: 0,
          points: 1,
        },
      })),
      {
        level: 'NB',
        topic: 'Bài 1',
        body: {
          section: 'I',
          content: 'Bài 1 A',
          options: ['A', 'B', 'C', 'D'],
          correctOption: 0,
          points: 1,
        },
      },
      {
        level: 'TH',
        topic: 'Bài 10',
        body: {
          section: 'II',
          content: 'Bài 10',
          points: 1,
          statements: ['a', 'b', 'c', 'd'].map(content => ({
            content,
            correct: true,
          })),
        },
      },
    ],
  }).items;
  await bank.changeItems(teacher.id, source.id, items);

  const listed = (await bank.list(teacher.id)).find(item => item.id === source.id);
  assert.deepEqual(
    [...listed.topics].sort(),
    ['Bài 1', 'Bài 9', 'Bài 10'].sort()
  );
  assert.equal(listed.topicAvailable['I|NB|Bài 9'], 2);
  assert.equal(listed.topicAvailable['I|NB|Bài 1'], 1);
  assert.equal(listed.untagged, 0);

  const payload = validation.createExamSchema.parse({
    title: 'Grouped draw',
    subject: 'SQL',
    durationMinutes: 60,
    classIds: [classroom.id],
    openAt: new Date(Date.now() - 1000),
    maxAttempts: 1,
    shuffleQuestions: false,
    shuffleOptions: false,
    showScore: true,
    drawPlan: {
      bankId: source.id,
      points: { I: 0.25, III: 0.5 },
      groups: [
        {
          label: 'Bài 9-10',
          topics: ['Bài 9', 'Bài 10'],
          rules: [
            { section: 'I', level: 'NB', count: 1 },
            { section: 'II', level: 'TH', count: 1 },
          ],
        },
        {
          label: 'Bài 1-8',
          topics: ['Bài 1'],
          rules: [{ section: 'I', level: 'NB', count: 1 }],
        },
      ],
    },
  });
  const shortage = structuredClone(payload);
  shortage.drawPlan.groups[1].rules[0].count = 2;
  await assert.rejects(exams.createExam(teacher.id, shortage), {
    statusCode: 409,
  });
  const overlap = structuredClone(payload);
  overlap.drawPlan.groups[1].topics = ['Bài 9'];
  assert.throws(() => validation.createExamSchema.parse(overlap));

  const exam = await exams.createExam(teacher.id, payload);
  assert.equal(exam.questionCount, 3);

  const view = await attempts.startAttempt(exam.id, identity(exam));
  const choiceQuestions = view.questions.filter(question => question.section === 'I');
  assert.equal(choiceQuestions.length, 2);
  assert(choiceQuestions.some(question => question.content === 'Bài 1 A'));
  assert(
    choiceQuestions.some(question =>
      ['Bài 9 A', 'Bài 9 B'].includes(question.content)
    )
  );
  assert.equal(view.questions.filter(question => question.section === 'II').length, 1);

  const frozen = await prisma.question.findMany({ where: { examId: exam.id } });
  assert.equal(frozen.filter(question => question.topic === 'Bài 9').length, 2);
  assert.equal(frozen.filter(question => question.topic === 'Bài 10').length, 1);
  assert.equal(frozen.filter(question => question.topic === 'Bài 1').length, 1);
});
