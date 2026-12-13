const bank = require('./bank.service');
const jwt = require('jsonwebtoken');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { withTransactionRetry } = require('../../utils/transaction');
const { getAttemptNumber } = require('./attempt-number');
const { getPagination, paginationMeta } = require('../../utils/pagination');
const {
  ATTEMPT_STATUS,
  getExamPhase,
  calculateTotals,
  examTotals,
  shuffleArray,
  normalizeAnswers,
  roundScore,
} = require('./exam.utils');
const { getExamClassIds, getClassesByIds } = require('./exam.classes');
const {
  normalizeTrueFalseScores,
  normalizeStatements,
  normalizeStatementAnswers,
  normalizeShortAnswer,
  isValidShortAnswer,
  getQuestionMaxPoints,
  gradeQuestion,
} = require('./exam.grading');

const publicClassSelect = {
  id: true,
  name: true,
  schoolYear: true,
  isArchived: true,
};

const ARCHIVED_CLASS_MESSAGE =
  'Lớp học của học sinh đã được lưu trữ. Vui lòng liên hệ giáo viên để được hỗ trợ.';

const publicExamInclude = {
  class: { select: publicClassSelect },
  teacher: { select: { fullName: true } },
  questions: {
    where: { OR: [{ sourceId: null }, { sourceId: { isSet: false } }] },
    select: { section: true, points: true },
  },
};

const attemptInclude = {
  student: {
    select: { id: true, studentCode: true, fullName: true },
  },
  exam: {
    include: {
      class: { select: publicClassSelect },
      teacher: { select: { fullName: true } },
    },
  },
};

function signAttemptToken(attemptId) {
  return jwt.sign({ scope: 'EXAM_ATTEMPT', attemptId }, env.JWT_SECRET, {
    expiresIn: '24h',
  });
}

function publicExamSummary(exam, classes = []) {
  const trueFalseScores = normalizeTrueFalseScores(exam.trueFalseScores);
  const totals = examTotals(exam);
  const activeClasses = classes.filter((classroom) => !classroom.isArchived);
  const primaryClass =
    exam.class && !exam.class.isArchived ? exam.class : activeClasses[0];
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    description: exam.description,
    durationMinutes: exam.durationMinutes,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
    maxAttempts: exam.maxAttempts,
    trueFalseScores,
    showScore: exam.showScore,
    phase: getExamPhase(exam),
    questionCount: totals.questionCount,
    totalPoints: totals.totalPoints,
    className: primaryClass?.name,
    schoolYear: primaryClass?.schoolYear,
    classes: activeClasses,
    teacherName: exam.teacher?.fullName,
  };
}

async function listPublicExams({ page, limit, search }) {
  const { page: safePage, limit: safeLimit, skip } = getPagination(page, limit);
  const activeClassIds = (
    await prisma.class.findMany({ where: { isArchived: false }, select: { id: true } })
  ).map((classroom) => classroom.id);
  if (!activeClassIds.length) {
    return { items: [], pagination: paginationMeta(0, safePage, safeLimit) };
  }

  const where = {
    OR: [{ classIds: { hasSome: activeClassIds } }, { classId: { in: activeClassIds } }],
  };
  if (search) where.searchText = { contains: search.toLowerCase() };

  const [exams, total] = await Promise.all([
    prisma.exam.findMany({
      where,
      include: publicExamInclude,
      orderBy: { openAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.exam.count({ where }),
  ]);

  const classes = await getClassesByIds(exams.flatMap((exam) => getExamClassIds(exam)));
  const classMap = new Map(classes.map((classroom) => [classroom.id, classroom]));

  return {
    items: exams.map((exam) =>
      publicExamSummary(
        exam,
        getExamClassIds(exam)
          .map((classId) => classMap.get(classId))
          .filter(Boolean)
      )
    ),
    pagination: paginationMeta(total, safePage, safeLimit),
  };
}

async function getPublicExam(examId) {
  const exam = await prisma.exam.findFirst({
    where: { id: examId },
    include: publicExamInclude,
  });
  if (!exam) {
    throw new ApiError(404, 'Không tìm thấy đề thi');
  }
  const summary = publicExamSummary(exam, await getClassesByIds(getExamClassIds(exam)));
  if (!summary.classes.length) {
    throw new ApiError(404, 'Không tìm thấy đề thi');
  }
  return summary;
}

async function findEnrollmentWithActiveClass(studentId, classIds, db = prisma) {
  const enrollments = await db.enrollment.findMany({
    where: { studentId, classId: { in: classIds } },
    include: { class: { select: publicClassSelect } },
  });
  return {
    enrollment: enrollments.find((item) => !item.class.isArchived) || null,
    hasArchived: enrollments.some((item) => item.class.isArchived),
  };
}

async function lookupExamStudent({ accessCode, studentCode }) {
  const normalizedAccessCode = accessCode.trim().toUpperCase();
  const exam = await prisma.exam.findUnique({
    where: { accessCode: normalizedAccessCode },
    include: publicExamInclude,
  });
  if (!exam) {
    throw new ApiError(404, 'Mã ca thi không tồn tại');
  }

  const normalizedStudentCode = studentCode.trim().toUpperCase();
  const student = await prisma.student.findUnique({
    where: { studentCode: normalizedStudentCode },
  });
  if (!student) {
    throw new ApiError(403, 'Mã học sinh không tồn tại trong lớp của đề thi');
  }

  const examClassIds = getExamClassIds(exam);
  const { enrollment, hasArchived } = await findEnrollmentWithActiveClass(
    student.id,
    examClassIds
  );
  if (!enrollment) {
    throw new ApiError(
      403,
      hasArchived ? ARCHIVED_CLASS_MESSAGE : 'Học sinh không thuộc lớp của đề thi'
    );
  }

  const attempts = await prisma.examAttempt.findMany({
    where: { examId: exam.id, studentId: student.id },
    select: { status: true },
  });
  const inProgress = attempts.find(
    (attempt) => attempt.status === ATTEMPT_STATUS.IN_PROGRESS
  );

  return {
    exam: publicExamSummary(exam, await getClassesByIds(examClassIds)),
    student: {
      id: student.id,
      studentCode: student.studentCode,
      fullName: student.fullName,
      className: enrollment.class.name,
    },
    attempt: {
      hasInProgress: Boolean(inProgress),
      attemptsUsed: attempts.length,
      completedAttempts: attempts.filter(
        (attempt) => attempt.status !== ATTEMPT_STATUS.IN_PROGRESS
      ).length,
      maxAttempts: exam.maxAttempts,
    },
  };
}

function buildOptionOrders(exam) {
  const optionOrders = {};
  for (const question of exam.questions) {
    const indexes = question.options.map((_, index) => index);
    optionOrders[question.id] = exam.shuffleOptions ? shuffleArray(indexes) : indexes;
  }
  return optionOrders;
}

function sanitizeAnswers(answers, questions) {
  const questionMap = new Map(questions.map((question) => [question.id, question]));
  const answerMap = new Map();
  for (const answer of normalizeAnswers(answers)) {
    const question = questionMap.get(answer.questionId);
    if (!question) continue;

    if (question.section === 'II') {
      const statementAnswers = normalizeStatementAnswers(answer.statementAnswers);
      if (statementAnswers.some((value) => value !== null)) {
        answerMap.set(answer.questionId, {
          questionId: answer.questionId,
          statementAnswers,
        });
      }
      continue;
    }

    if (question.section === 'III') {
      const textAnswer = normalizeShortAnswer(answer.textAnswer);
      if (isValidShortAnswer(textAnswer)) {
        answerMap.set(answer.questionId, {
          questionId: answer.questionId,
          textAnswer,
        });
      }
      continue;
    }

    if (
      Number.isInteger(answer.selectedOption) &&
      answer.selectedOption >= 0 &&
      answer.selectedOption < question.options.length
    ) {
      answerMap.set(answer.questionId, {
        questionId: answer.questionId,
        selectedOption: answer.selectedOption,
      });
    }
  }
  return [...answerMap.values()];
}

function buildAttemptSummary(attempt) {
  return {
    id: attempt.id,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    showScore: attempt.exam.showScore,
    score: attempt.exam.showScore ? attempt.score : null,
    maxScore: attempt.exam.showScore ? attempt.maxScore : null,
    correctCount: attempt.exam.showScore ? attempt.correctCount : null,
    exitCount: attempt.exitCount || 0,
  };
}

function buildExamSummary(attempt) {
  const { exam } = attempt;
  const trueFalseScores = normalizeTrueFalseScores(attempt.trueFalseScoresSnapshot ?? exam.trueFalseScores);
  const questions = Array.isArray(attempt.questionSnapshot) ? attempt.questionSnapshot : exam.questions;
  const totals = calculateTotals(questions, trueFalseScores);
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    durationMinutes: exam.durationMinutes,
    className: exam.class?.name,
    teacherName: exam.teacher?.fullName,
    questionCount: totals.questionCount,
    totalPoints: totals.totalPoints,
    showScore: exam.showScore,
    trueFalseScores,
    sectionTitles: exam.sectionTitles || {},
  };
}

function buildTakingView(attempt) {
  const attemptQuestions = Array.isArray(attempt.questionSnapshot)
    ? attempt.questionSnapshot
    : attempt.exam.questions;
  const trueFalseScores = normalizeTrueFalseScores(
    attempt.trueFalseScoresSnapshot ?? attempt.exam.trueFalseScores
  );
  const questionMap = new Map(attemptQuestions.map((question) => [question.id, question]));
  const storedOrder = Array.isArray(attempt.questionOrder) ? attempt.questionOrder : [];
  const orderedIds = storedOrder.length
    ? storedOrder
    : attemptQuestions.map((question) => question.id);
  const optionOrders =
    attempt.optionOrders && typeof attempt.optionOrders === 'object'
      ? attempt.optionOrders
      : {};

  const questions = orderedIds
    .map((questionId) => questionMap.get(questionId))
    .filter(Boolean)
    .map((question) => {
      const order = Array.isArray(optionOrders[question.id])
        ? optionOrders[question.id]
        : question.options.map((_, index) => index);
      const base = {
        id: question.id,
        section: question.section,
        content: question.content,
        imageUrl: question.imageUrl || '',
        points: getQuestionMaxPoints(question, trueFalseScores),
      };

      if (question.section === 'II') {
        return {
          ...base,
          options: [],
          statements: normalizeStatements(question.statements).map(
            (statement, index) => ({
              index,
              content: statement.content,
            })
          ),
        };
      }

      if (question.section === 'III') {
        return {
          ...base,
          options: [],
          answerBoxes: 4,
        };
      }

      return {
        ...base,
        options: order
          .filter((index) => question.options[index] !== undefined)
          .map((index) => ({ index, text: question.options[index] })),
      };
    });

  return {
    attempt: buildAttemptSummary(attempt),
    exam: buildExamSummary(attempt),
    student: attempt.student,
    questions,
    answers: normalizeAnswers(attempt.answers),
    serverTime: new Date().toISOString(),
  };
}

function buildResultView(attempt) {
  const showScore = attempt.exam.showScore;
  return {
    attempt: buildAttemptSummary(attempt),
    exam: buildExamSummary(attempt),
    student: attempt.student,
    showScore,
    serverTime: new Date().toISOString(),
  };
}

async function getAttemptContext(attemptId, db = prisma) {
  const attempt = await db.examAttempt.findUnique({
    where: { id: attemptId },
    include: attemptInclude,
  });
  if (!attempt) {
    throw new ApiError(404, 'Không tìm thấy phiên làm bài');
  }
  if (!Array.isArray(attempt.questionSnapshot)) {
    attempt.exam.questions = await db.question.findMany({
      where: { examId: attempt.examId }, orderBy: { order: 'asc' },
    });
  }
  return { ...attempt, attemptNumber: await getAttemptNumber(attempt, db) };
}

async function finalizeAttempt(attemptId, answers) {
  return withTransactionRetry(async (transaction) => {
    const attempt = await getAttemptContext(attemptId, transaction);
    return finalizeAttemptInTransaction(transaction, attempt, answers);
  });
}

// Keep the prompt and option positions seen by this student when correcting a key.
function applyKey(original, current) {
  if (!current || original.section !== current.section) return original;
  const question = { ...original, points: current.points, fullCredit: Boolean(current.fullCredit) };
  if (original.section === 'II') {
    question.statements = normalizeStatements(original.statements).map((item, i) => ({
      ...item, correct: current.statements[i].correct,
    }));
  } else if (original.section === 'III') {
    question.correctText = current.correctText;
  } else {
    question.correctOption = current.correctOption;
  }
  return question;
}

async function finalizeAttemptInTransaction(transaction, attempt, answers) {
  if (attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) {
    return attempt;
  }

  let questions = Array.isArray(attempt.questionSnapshot)
    ? attempt.questionSnapshot
    : attempt.exam.questions;
  if (attempt.exam.drawPlan) {
    const keys = await transaction.question.findMany({
      where: { examId: attempt.examId, id: { in: attempt.questionOrder } },
    });
    const current = new Map(keys.map(q => [q.id, q]));
    questions = questions.map(q => applyKey(q, current.get(q.id)));
  }
  const autoSubmitted = attemptExpired(attempt);
  const safeAnswers = sanitizeAnswers(
    autoSubmitted ? attempt.answers : answers ?? attempt.answers,
    questions
  );
  const answerMap = new Map(safeAnswers.map((answer) => [answer.questionId, answer]));
  const trueFalseScores = normalizeTrueFalseScores(
    attempt.trueFalseScoresSnapshot ?? attempt.exam.trueFalseScores
  );
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;

  for (const question of questions) {
    const grade = gradeQuestion(question, answerMap.get(question.id), trueFalseScores);
    maxScore += grade.maxPoints;
    score += grade.earnedPoints;
    if (grade.isCorrect) {
      correctCount += 1;
    }
  }

  const writeTime = new Date();
  // If grading crossed the deadline, discard the incoming answers and grade the
  // stored draft instead. Concurrent draft writes cause a transaction retry.
  if (!autoSubmitted && attemptExpired(attempt, writeTime)) {
    return finalizeAttemptInTransaction(transaction, attempt);
  }
  const result = await transaction.examAttempt.updateMany({
    where: {
      id: attempt.id,
      status: ATTEMPT_STATUS.IN_PROGRESS,
      ...(!autoSubmitted ? { expiresAt: { gt: writeTime } } : {}),
    },
    data: {
      answers: safeAnswers,
      questionSnapshot: attempt.exam.drawPlan ? questions : undefined,
      status: autoSubmitted ? ATTEMPT_STATUS.AUTO_SUBMITTED : ATTEMPT_STATUS.SUBMITTED,
      score: roundScore(score),
      maxScore: roundScore(maxScore),
      correctCount,
      submittedAt: writeTime,
    },
  });
  const current = await getAttemptContext(attempt.id, transaction);
  if (!result.count && current.status === ATTEMPT_STATUS.IN_PROGRESS) {
    return finalizeAttemptInTransaction(transaction, current);
  }
  return current;
}

function attemptExpired(attempt, now = new Date()) {
  return (
    now >= new Date(attempt.expiresAt) ||
    (attempt.exam.closeAt && now >= new Date(attempt.exam.closeAt))
  );
}

async function finalizeExpiredAttempts({ examId } = {}) {
  const cutoff = new Date();
  let finalized = 0;
  // Bound memory per batch, but drain every expired attempt before returning.
  for (;;) {
    const expired = await prisma.examAttempt.findMany({
      where: {
        status: ATTEMPT_STATUS.IN_PROGRESS,
        OR: [
          { expiresAt: { lte: cutoff } },
          // MongoDB coi null là nhỏ hơn mọi Date nên phải loại closeAt null tường minh,
          // nếu không đề không đặt giờ đóng sẽ bị coi là đã hết hạn.
          { exam: { is: { closeAt: { lte: cutoff, not: null } } } },
        ],
        ...(examId ? { examId } : {}),
      },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: 200,
      select: { id: true },
    });
    if (!expired.length) return finalized;
    for (const attempt of expired) {
      try {
        await finalizeAttempt(attempt.id);
        finalized += 1;
      } catch (error) {
        // A teacher may delete an attempt while this batch is being processed.
        if (error.statusCode !== 404) throw error;
      }
    }
  }
}

async function regradeExamAttempts(examId, questionId) {
  await finalizeExpiredAttempts({ examId });
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { id: true, questions: true, trueFalseScores: true },
  });
  if (!exam) {
    throw new ApiError(404, 'Không tìm thấy đề thi');
  }

  const currentQuestions = new Map(exam.questions.map((question) => [question.id, question]));
  const trueFalseScores = normalizeTrueFalseScores(exam.trueFalseScores);
  const attempts = await prisma.examAttempt.findMany({
    where: {
      examId,
      ...(questionId ? { questionOrder: { has: questionId } } : {}),
      status: { in: [ATTEMPT_STATUS.SUBMITTED, ATTEMPT_STATUS.AUTO_SUBMITTED] },
    },
    select: {
      id: true,
      answers: true,
      questionOrder: true,
      questionSnapshot: true,
      trueFalseScoresSnapshot: true,
      updatedAt: true,
    },
  });

  let regraded = 0;
  for (const attempt of attempts) {
    const order =
      Array.isArray(attempt.questionOrder) && attempt.questionOrder.length
        ? attempt.questionOrder
        : Array.isArray(attempt.questionSnapshot)
          ? attempt.questionSnapshot.map((question) => question.id)
          : [];
    const snapshot = Array.isArray(attempt.questionSnapshot) ? attempt.questionSnapshot : [];
    const originals = new Map(snapshot.map(question => [question.id, question]));
    const scale = questionId ? attempt.trueFalseScoresSnapshot ?? trueFalseScores : trueFalseScores;
    const questions = order.map(id => {
      const original = originals.get(id);
      const current = currentQuestions.get(id);
      if (!original) return current && snapshotQuestion(current);
      if (questionId && id !== questionId) return original;
      return applyKey(original, current);
    }).filter(Boolean);
    if (!questions.length) continue;

    const safeAnswers = sanitizeAnswers(attempt.answers, questions);
    const answerMap = new Map(safeAnswers.map((answer) => [answer.questionId, answer]));
    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    for (const question of questions) {
      const grade = gradeQuestion(question, answerMap.get(question.id), scale);
      maxScore += grade.maxPoints;
      score += grade.earnedPoints;
      if (grade.isCorrect) correctCount += 1;
    }

    const result = await prisma.examAttempt.updateMany({
      where: { id: attempt.id, updatedAt: attempt.updatedAt },
      data: {
        questionSnapshot: questions,
        trueFalseScoresSnapshot: scale,
        score: roundScore(score),
        maxScore: roundScore(maxScore),
        correctCount,
      },
    });
    if (!result.count && await prisma.examAttempt.count({ where: { id: attempt.id } })) {
      throw new ApiError(409, 'Bài làm vừa được cập nhật. Vui lòng chấm lại để áp dụng đáp án mới nhất.');
    }
    regraded += result.count;
  }

  return regraded;
}

async function getAttemptForStudent(attemptId) {
  let attempt = await getAttemptContext(attemptId);
  if (attempt.status === ATTEMPT_STATUS.IN_PROGRESS && attemptExpired(attempt)) {
    attempt = await finalizeAttempt(attempt.id);
  }

  if (attempt.status === ATTEMPT_STATUS.IN_PROGRESS) {
    return buildTakingView(attempt);
  }
  return buildResultView(attempt);
}

async function finalizeOrResumeAttempt(transaction, attempt) {
  return attemptExpired(attempt)
    ? finalizeAttemptInTransaction(transaction, attempt)
    : attempt;
}

async function startAttempt(examId, identity) {
  const created = await withTransactionRetry(
    transaction => startAttemptInTransaction(transaction, examId, identity),
    { retries: 7, timeout: 20000 }
  );
  const view = await getAttemptForStudent(created.id);
  return { token: signAttemptToken(created.id), ...view };
}

function snapshotQuestion(question) {
  return {
    id: question.id,
    content: question.content,
    imageUrl: question.imageUrl || null,
    section: question.section,
    options: question.options,
    correctOption: question.correctOption,
    statements: normalizeStatements(question.statements),
    correctText: question.correctText || '',
    points: question.points,
    fullCredit: Boolean(question.fullCredit),
    order: question.order,
  };
}

async function startAttemptInTransaction(transaction, examId, { studentCode, accessCode }) {
  const exam = await transaction.exam.findFirst({
    where: { id: examId },
    include: {
      class: { select: publicClassSelect },
      teacher: { select: { fullName: true } },
    },
  });
  if (!exam) {
    throw new ApiError(404, 'Đề thi không tồn tại');
  }

  const now = new Date();
  const phase = getExamPhase(exam, now);
  if (phase === 'UPCOMING') {
    throw new ApiError(400, 'Ca thi chưa mở');
  }
  if (phase === 'ENDED') {
    throw new ApiError(400, 'Ca thi đã kết thúc');
  }
  if (exam.accessCode.toUpperCase() !== accessCode) {
    throw new ApiError(403, 'Mã ca thi không đúng');
  }

  const normalizedStudentCode = studentCode.trim().toUpperCase();
  const student = await transaction.student.findUnique({
    where: { studentCode: normalizedStudentCode },
  });
  if (!student) {
    throw new ApiError(403, 'Mã học sinh không tồn tại trong lớp của đề thi');
  }

  const examClassIds = getExamClassIds(exam);
  const { enrollment, hasArchived } = await findEnrollmentWithActiveClass(
    student.id,
    examClassIds,
    transaction
  );
  if (!enrollment) {
    throw new ApiError(
      403,
      hasArchived ? ARCHIVED_CLASS_MESSAGE : 'Học sinh không thuộc lớp của đề thi'
    );
  }

  // Serialize starts for the same student across tabs and server instances.
  // A conflicting transaction retries and then resumes the already-created attempt.
  await transaction.student.update({
    where: { id: student.id },
    data: { updatedAt: new Date() },
  });
  const attempts = await transaction.examAttempt.findMany({
    where: { examId, studentId: student.id },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, questionOrder: true },
  });

  const inProgress = attempts.find(
    (attempt) => attempt.status === ATTEMPT_STATUS.IN_PROGRESS
  );

  if (inProgress) {
    return finalizeOrResumeAttempt(transaction, await getAttemptContext(inProgress.id, transaction));
  }

  if (exam.maxAttempts > 0 && attempts.length >= exam.maxAttempts) {
    throw new ApiError(409, `Bạn đã sử dụng hết ${exam.maxAttempts} lượt làm bài`);
  }

  const durationEnd = now.getTime() + exam.durationMinutes * 60 * 1000;
  const expiresAt = new Date(
    exam.closeAt ? Math.min(durationEnd, new Date(exam.closeAt).getTime()) : durationEnd
  );
  if (expiresAt <= now) {
    throw new ApiError(400, 'Ca thi đã kết thúc');
  }

  if (exam.drawPlan) {
    await bank.freezePool(transaction, exam);
    const candidates = await transaction.question.findMany({
      where: { examId }, select: { id: true, order: true, level: true, section: true, topic: true },
    });
    const prior = new Set(attempts.flatMap(item => item.questionOrder));
    const selected = bank.draw(exam.drawPlan, candidates, prior);
    exam.questions = await transaction.question.findMany({
      where: { examId, id: { in: selected.map(q => q.id) } }, orderBy: { order: 'asc' },
    });
  } else {
    exam.questions = await transaction.question.findMany({ where: { examId }, orderBy: { order: 'asc' } });
  }

  const sectionOrder = ['I', 'II', 'III'];
  const groupedQuestions = sectionOrder
    .map((section) => exam.questions.filter((question) => question.section === section))
    .flat();
  const remainingQuestions = exam.questions.filter(
    (question) => !sectionOrder.includes(question.section)
  );
  const orderedQuestions = [...groupedQuestions, ...remainingQuestions];
  const questionOrder = exam.shuffleQuestions
    ? sectionOrder.flatMap((section) =>
        shuffleArray(
          orderedQuestions
            .filter((question) => question.section === section)
            .map((question) => question.id)
        )
      ).concat(
        remainingQuestions.map((question) => question.id)
      )
    : orderedQuestions.map((question) => question.id);

  return transaction.examAttempt.create({
    data: {
      examId,
      studentId: student.id,
      status: ATTEMPT_STATUS.IN_PROGRESS,
      answers: [],
      questionOrder,
      optionOrders: buildOptionOrders(exam),
      questionSnapshot: exam.questions.map(snapshotQuestion),
      trueFalseScoresSnapshot: normalizeTrueFalseScores(exam.trueFalseScores),
      expiresAt,
    },
    include: attemptInclude,
  });
}

async function saveAttemptAnswers(attemptId, answers) {
  return withTransactionRetry(async (transaction) => {
    const attempt = await getAttemptContext(attemptId, transaction);
    if (attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) {
      return { alreadySubmitted: true, ...buildResultView(attempt) };
    }
    const questions = Array.isArray(attempt.questionSnapshot)
      ? attempt.questionSnapshot
      : attempt.exam.questions;
    const safeAnswers = sanitizeAnswers(answers, questions);
    const writeTime = new Date();
    if (attemptExpired(attempt, writeTime)) {
      const finalized = await finalizeAttemptInTransaction(transaction, attempt);
      return { autoSubmitted: true, ...buildResultView(finalized) };
    }
    const result = await transaction.examAttempt.updateMany({
      where: {
        id: attemptId,
        status: ATTEMPT_STATUS.IN_PROGRESS,
        expiresAt: { gt: writeTime },
      },
      data: { answers: safeAnswers },
    });
    if (!result.count) {
      const current = await getAttemptContext(attemptId, transaction);
      const finalized = await finalizeAttemptInTransaction(transaction, current);
      return { alreadySubmitted: true, ...buildResultView(finalized) };
    }
    return {
      savedAt: writeTime.toISOString(),
      serverTime: new Date().toISOString(),
      answers: safeAnswers,
    };
  });
}

async function submitAttempt(attemptId, answers) {
  return buildResultView(await finalizeAttempt(attemptId, answers));
}

async function recordAttemptExit(attemptId) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    select: { status: true },
  });
  if (!attempt) {
    throw new ApiError(404, 'Không tìm thấy phiên làm bài');
  }
  if (attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) {
    return { exitCount: null, ignored: true };
  }

  const updated = await prisma.examAttempt.update({
    where: { id: attemptId },
    data: { exitCount: { increment: 1 } },
    select: { exitCount: true },
  });

  return {
    exitCount: updated.exitCount,
    recordedAt: new Date().toISOString(),
  };
}

module.exports = {
  listPublicExams,
  getPublicExam,
  lookupExamStudent,
  startAttempt,
  getAttemptForStudent,
  saveAttemptAnswers,
  submitAttempt,
  recordAttemptExit,
  finalizeExpiredAttempts,
  regradeExamAttempts,
};
