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
const { exportBackup, backupSchema } = require('../src/modules/admin-data/admin-backup.service');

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

test('backups accept legacy attempt numbers but no longer persist them', async () => {
  const backup = await exportBackup();
  for (const attempt of backup.data.examAttempts) {
    assert.equal(Object.hasOwn(attempt, 'attemptNumber'), false);
    attempt.attemptNumber = 1;
  }
  const parsed = backupSchema.parse(backup);
  assert(parsed.data.examAttempts.every((attempt) => !Object.hasOwn(attempt, 'attemptNumber')));
});
