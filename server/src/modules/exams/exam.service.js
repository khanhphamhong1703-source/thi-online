const bank = require('./bank.service');
const prisma = require('../../config/prisma');
const ApiError = require('../../utils/ApiError');
const { getAttemptNumber, getAttemptNumberMap } = require('./attempt-number');
const { getPagination, paginationMeta } = require('../../utils/pagination');
const { normalizeSearchText } = require('../../utils/search');
const {
  classSelect,
  getExamClassIds,
  getClassesByIds,
  getClassStudentIds,
  assertOwnedClasses,
} = require('./exam.classes');
const {
  generateAccessCode,
  getExamPhase,
  calculateTotals,
  examTotals,
  normalizeAnswers,
} = require('./exam.utils');
const {
  normalizeTrueFalseScores,
  normalizeStatements,
  normalizeStatementAnswers,
  normalizeShortAnswer,
  getQuestionMaxPoints,
  gradeQuestion,
} = require('./exam.grading');
const {
  finalizeExpiredAttempts,
  regradeExamAttempts: regradeAttemptsData,
} = require('./attempt.service');

const examInclude = {
  class: { select: classSelect },
  questions: { orderBy: { order: 'asc' } },
  _count: { select: { attempts: true } },
};

const SECTION_ORDER = { I: 0, II: 1, III: 2 };

function sortQuestionsBySection(questions) {
  return questions
    .map((question, index) => ({ question, index }))
    .sort(
      (first, second) =>
        (SECTION_ORDER[first.question.section] ?? 0) -
          (SECTION_ORDER[second.question.section] ?? 0) ||
        first.index - second.index
    )
    .map((item) => item.question);
}

function normalizeQuestionForCompare(question) {
  const section = question.section || 'I';
  const options = section === 'I' ? question.options || [] : [];
  return {
    id: question.id || null,
    section,
    content: String(question.content || '').trim(),
    imageUrl: String(question.imageUrl || ''),
    options: options.map((option) => String(option || '').trim()),
    correctOption: section === 'I' ? Number(question.correctOption) || 0 : 0,
    statements: normalizeStatements(question.statements),
    correctText: section === 'III' ? normalizeShortAnswer(question.correctText) : '',
    points: Number(question.points) || 0,
  };
}

function questionsChanged(currentQuestions, incomingQuestions) {
  const current = sortQuestionsBySection(currentQuestions).map(normalizeQuestionForCompare);
  const incoming = sortQuestionsBySection(incomingQuestions).map(normalizeQuestionForCompare);
  if (current.length !== incoming.length) return true;

  return incoming.some((question, index) => {
    const existing = current[index];
    if (!existing) return true;
    if (question.id !== existing.id || question.section !== existing.section) return true;
    if (question.content !== existing.content) return true;
    if (question.imageUrl !== existing.imageUrl) return true;
    if (question.correctOption !== existing.correctOption) return true;
    if (question.correctText !== existing.correctText) return true;
    if (
      question.options.length !== existing.options.length ||
      question.options.some((option, optionIndex) => option !== existing.options[optionIndex])
    ) {
      return true;
    }
    if (
      question.statements.some(
        (statement, statementIndex) =>
          statement.content !== existing.statements[statementIndex].content ||
          statement.correct !== existing.statements[statementIndex].correct
      )
    ) {
      return true;
    }
    // Điểm Phần II lấy từ thang điểm Đúng/Sai nên đổi thang điểm không phải là sửa câu hỏi.
    return question.section !== 'II' && Math.abs(question.points - existing.points) > 1e-9;
  });
}

function buildSearchText(title, subject, classrooms) {
  return [title, subject, ...classrooms.map((classroom) => classroom.name)]
    .join(' ')
    .toLowerCase();
}

function buildQuestionData(question, trueFalseScores) {
  const points =
    question.section === 'II'
      ? trueFalseScores[3]
      : Number(question.points || 0);
  const data = {
    content: question.content,
    imageUrl: normalizeOptional(question.imageUrl),
    options: question.section === 'I' ? question.options : [],
    correctOption: question.section === 'I' ? question.correctOption : 0,
    points,
    section: question.section,
  };
  if (question.section === 'II') {
    data.statements = normalizeStatements(question.statements);
  }
  if (question.section === 'III') {
    data.correctText = normalizeShortAnswer(question.correctText);
  }
  return data;
}

function normalizeOptional(value) {
  if (value === undefined) return undefined;
  const trimmed = String(value || '').trim();
  return trimmed || null;
}

async function generateUniqueAccessCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const accessCode = generateAccessCode();
    const existing = await prisma.exam.findUnique({ where: { accessCode } });
    if (!existing) return accessCode;
  }
  throw new ApiError(503, 'Không thể tạo mã ca thi. Vui lòng thử lại.');
}

function decorateExam(exam, now = new Date()) {
  const trueFalseScores = normalizeTrueFalseScores(exam.trueFalseScores);
  const totals = examTotals(exam);
  return {
    ...exam,
    trueFalseScores,
    phase: getExamPhase(exam, now),
    questionCount: totals.questionCount,
    totalPoints: totals.totalPoints,
    attemptCount: exam._count?.attempts ?? exam.attemptCount ?? 0,
    classes: exam.classes || (exam.class ? [exam.class] : []),
  };
}

async function assertExamOwner(examId, teacherId) {
  const exam = await prisma.exam.findFirst({
    where: { id: examId, teacherId },
    include: examInclude,
  });
  if (!exam) {
    throw new ApiError(404, 'Không tìm thấy đề thi');
  }
  return exam;
}

async function listExams(teacherId, { page, limit, search, classId }) {
  const { page: safePage, limit: safeLimit, skip } = getPagination(page, limit);
  const where = { teacherId };

  if (classId) {
    where.OR = [{ classId }, { classIds: { has: classId } }];
  }
  if (search) where.searchText = { contains: search.toLowerCase() };

  const [exams, total] = await Promise.all([
    prisma.exam.findMany({
      where,
      include: {
        class: { select: classSelect },
        questions: { where: { OR: [{ sourceId: null }, { sourceId: { isSet: false } }] }, select: { section: true, points: true } },
        _count: { select: { attempts: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.exam.count({ where }),
  ]);

  const allClassIds = exams.flatMap((exam) => getExamClassIds(exam));
  const classes = await getClassesByIds(allClassIds);
  const classMap = new Map(classes.map((classroom) => [classroom.id, classroom]));

  return {
    items: exams.map((exam) =>
      decorateExam({
        ...exam,
        classes: getExamClassIds(exam)
          .map((classId) => classMap.get(classId))
          .filter(Boolean),
      })
    ),
    pagination: paginationMeta(total, safePage, safeLimit),
  };
}

async function getExam(examId, teacherId, includeUsage = false) {
  const exam = await assertExamOwner(examId, teacherId);
  const classes = await getClassesByIds(getExamClassIds(exam));
  const activeAttemptCount = await prisma.examAttempt.count({
    where: { examId, status: 'IN_PROGRESS' },
  });
  if (exam.frozenAt && includeUsage) {
    const attempts = await prisma.examAttempt.findMany({
      where: { examId }, select: { questionOrder: true, status: true, answers: true },
    });
    const usage = new Map();
    const questionMap = new Map(exam.questions.map(q => [q.id, q]));
    for (const attempt of attempts) {
      const answers = new Map(normalizeAnswers(attempt.answers).map(a => [a.questionId, a]));
      for (const id of attempt.questionOrder) {
        const question = questionMap.get(id);
        if (!question) continue;
        const stats = usage.get(id) || { seen: 0, submitted: 0, correct: 0 };
        stats.seen += 1;
        if (attempt.status !== 'IN_PROGRESS') {
          stats.submitted += 1;
          if (gradeQuestion(question, answers.get(id), exam.trueFalseScores).isCorrect) stats.correct += 1;
        }
        usage.set(id, stats);
      }
    }
    exam.questions = exam.questions.map(q => ({ ...q, usage: usage.get(q.id) }));
  }
  if (exam.drawPlan && !includeUsage) exam.questions = [];
  return { ...decorateExam({ ...exam, classes }), activeAttemptCount };
}

async function createExam(teacherId, payload) {
  const classIds = [...new Set(payload.classIds)];
  const classrooms = await assertOwnedClasses(teacherId, classIds);
  const primaryClass = classrooms[0];
  const accessCode = await generateUniqueAccessCode();
  const searchText = buildSearchText(payload.title, payload.subject, classrooms);
  const orderedQuestions = sortQuestionsBySection(payload.questions || []);
  if (payload.drawPlan) await bank.sourcePool(prisma, teacherId, payload.drawPlan, payload.trueFalseScores);
  const trueFalseScores = normalizeTrueFalseScores(payload.trueFalseScores);

  const exam = await prisma.$transaction(async (transaction) => {
    const created = await transaction.exam.create({
      data: {
        title: payload.title,
        subject: payload.subject,
        description: normalizeOptional(payload.description),
        accessCode,
        drawPlan: payload.drawPlan,
        durationMinutes: payload.durationMinutes,
        openAt: payload.openAt,
        closeAt: payload.closeAt,
        maxAttempts: payload.maxAttempts,
        shuffleQuestions: payload.shuffleQuestions,
        shuffleOptions: payload.shuffleOptions,
        showScore: payload.showScore,
        sectionTitles: payload.sectionTitles,
        trueFalseScores,
        teacherId,
        classId: primaryClass?.id || null,
        classIds,
        searchText,
      },
    });

    for (let index = 0; index < orderedQuestions.length; index += 1) {
      const question = orderedQuestions[index];
      await transaction.question.create({
        data: {
          examId: created.id,
          ...buildQuestionData(question, trueFalseScores),
          order: index,
        },
      });
    }

    return transaction.exam.findUnique({
      where: { id: created.id },
      include: examInclude,
    });
  });

  return decorateExam({ ...exam, classes: classrooms });
}

async function updateExam(examId, teacherId, payload) {
  const storedExam = await assertExamOwner(examId, teacherId);
  if ((storedExam.drawPlan && payload.questions) || (!storedExam.drawPlan && payload.drawPlan)) {
    throw new ApiError(409, 'Không thể đổi loại đề sau khi tạo ca thi');
  }
  if (payload.drawPlan) {
    if (storedExam.frozenAt) throw new ApiError(409, 'Ca thi đã chốt ma trận câu hỏi');
    await bank.sourcePool(prisma, teacherId, payload.drawPlan, payload.trueFalseScores);
  }
  await finalizeExpiredAttempts({ examId });
  const inProgressAttempts = await prisma.examAttempt.count({
    where: { examId, status: 'IN_PROGRESS' },
  });
  const submittedQuestions = Array.isArray(payload.questions) ? payload.questions : null;
  if (
    inProgressAttempts > 0 &&
    submittedQuestions &&
    questionsChanged(storedExam.questions, submittedQuestions)
  ) {
    throw new ApiError(
      409,
      'Đang có học sinh làm bài nên không thể sửa câu hỏi. Bạn vẫn có thể lưu cấu hình đề thi.'
    );
  }

  const classIds = [...new Set(payload.classIds)];
  const classrooms = await assertOwnedClasses(teacherId, classIds);
  const primaryClass = classrooms[0];
  const searchText = buildSearchText(payload.title, payload.subject, classrooms);
  const trueFalseScores = normalizeTrueFalseScores(payload.trueFalseScores);
  const orderedQuestions =
    submittedQuestions && inProgressAttempts === 0
      ? sortQuestionsBySection(submittedQuestions)
      : null;

  const exam = await prisma.$transaction(async (transaction) => {
    if (payload.drawPlan) {
      const current = await transaction.exam.findUnique({ where: { id: examId } });
      if (current.frozenAt) throw new ApiError(409, 'Ca thi đã chốt ma trận câu hỏi');
    }
    await transaction.exam.update({
      where: { id: examId },
      data: {
        title: payload.title,
        subject: payload.subject,
        drawPlan: payload.drawPlan,
        description: normalizeOptional(payload.description),
        durationMinutes: payload.durationMinutes,
        openAt: payload.openAt,
        closeAt: payload.closeAt,
        maxAttempts: payload.maxAttempts,
        shuffleQuestions: payload.shuffleQuestions,
        shuffleOptions: payload.shuffleOptions,
        showScore: payload.showScore,
        sectionTitles: payload.sectionTitles,
        trueFalseScores,
        classId: primaryClass?.id || null,
        classIds,
        searchText,
      },
    });

    if (orderedQuestions) {
      const existingQuestions = await transaction.question.findMany({
        where: { examId },
        select: { id: true },
      });
      const ownedIds = new Set(existingQuestions.map((question) => question.id));
      const keepIds = orderedQuestions
        .map((question) => question.id)
        .filter((questionId) => questionId && ownedIds.has(questionId));
      await transaction.question.deleteMany({
        where: { examId, id: { notIn: keepIds } },
      });
      for (let index = 0; index < orderedQuestions.length; index += 1) {
        const question = orderedQuestions[index];
        const data = {
          ...buildQuestionData(question, trueFalseScores),
          order: index,
        };
        if (question.id && ownedIds.has(question.id)) {
          await transaction.question.update({ where: { id: question.id }, data });
        } else {
          await transaction.question.create({ data: { examId, ...data } });
        }
      }
    } else if (inProgressAttempts === 0) {
      await transaction.question.updateMany({
        where: { examId, section: 'II' },
        data: { points: trueFalseScores[3] },
      });
    }

    return transaction.exam.findUnique({ where: { id: examId }, include: examInclude });
  });

  return decorateExam({ ...exam, classes: classrooms });
}

async function deleteExam(examId, teacherId) {
  const exam = await assertExamOwner(examId, teacherId);
  const attemptCount = exam._count?.attempts ?? 0;

  await prisma.$transaction(async (transaction) => {
    await transaction.examAttempt.deleteMany({ where: { examId } });
    await transaction.question.deleteMany({ where: { examId } });
    await transaction.exam.delete({ where: { id: examId } });
  });

  return {
    id: exam.id,
    title: exam.title,
    questionCount: exam.questions?.length ?? 0,
    attemptCount,
  };
}

const RESULT_SORT_FIELDS = {
  student: (dir) => ({ student: { fullName: dir } }),
  exitCount: (dir) => ({ exitCount: dir }),
  startedAt: (dir) => ({ startedAt: dir }),
  submittedAt: (dir) => ({ submittedAt: dir }),
  status: (dir) => ({ status: dir }),
  score: (dir) => ({ score: dir }),
};

const RESULT_STUDENT_SELECT = {
  id: true,
  studentCode: true,
  fullName: true,
  dateOfBirth: true,
  email: true,
};

async function getNotStartedStudentIds(examId, examClassIds, classId) {
  const targetClassIds = classId ? [classId] : examClassIds;
  const enrollments = targetClassIds.length
    ? await prisma.enrollment.findMany({
        where: { classId: { in: targetClassIds } },
        select: { studentId: true },
      })
    : [];
  const enrolledIds = [...new Set(enrollments.map((enrollment) => enrollment.studentId))];
  if (!enrolledIds.length) return [];

  const attemptRows = await prisma.examAttempt.findMany({
    where: { examId, studentId: { in: enrolledIds } },
    select: { studentId: true },
  });
  const attemptedIds = new Set(attemptRows.map((attempt) => attempt.studentId));
  return enrolledIds.filter((studentId) => !attemptedIds.has(studentId));
}

async function getNotStartedStudents(examId, examClassIds, { classId, search, sort, dir, skip, limit }) {
  const notStartedIds = await getNotStartedStudentIds(examId, examClassIds, classId);
  if (!notStartedIds.length) return { students: [], total: 0 };

  const where = { id: { in: notStartedIds } };
  if (search) where.searchText = { contains: normalizeSearchText(search) };

  const [students, total] = await Promise.all([
    prisma.student.findMany({
      where,
      select: RESULT_STUDENT_SELECT,
      orderBy: [
        { fullName: sort === 'student' && dir === 'desc' ? 'desc' : 'asc' },
        { id: 'asc' },
      ],
      skip,
      take: limit,
    }),
    prisma.student.count({ where }),
  ]);

  return { students, total };
}

async function listNotStartedStudents(examId, examClassIds, { classId, search }) {
  const notStartedIds = await getNotStartedStudentIds(examId, examClassIds, classId);
  if (!notStartedIds.length) return [];

  const where = { id: { in: notStartedIds } };
  if (search) where.searchText = { contains: normalizeSearchText(search) };

  return prisma.student.findMany({
    where,
    select: RESULT_STUDENT_SELECT,
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
  });
}

const RESULT_STATUS_RANK = {
  NOT_STARTED: 0,
  IN_PROGRESS: 1,
  AUTO_SUBMITTED: 2,
  SUBMITTED: 3,
};

function compareResultRows(first, second, sort, dir) {
  const factor = dir === 'asc' ? 1 : -1;
  const pick = (row) => {
    switch (sort) {
      case 'student':
        return String(row.student?.fullName || '');
      case 'attemptNumber':
        return row.attemptNumber ?? 0;
      case 'exitCount':
        return row.exitCount ?? 0;
      case 'submittedAt':
        return row.submittedAt ? new Date(row.submittedAt).getTime() : null;
      case 'status':
        return RESULT_STATUS_RANK[row.status] ?? 99;
      case 'score':
        return row.score ?? null;
      case 'startedAt':
      default:
        return row.startedAt ? new Date(row.startedAt).getTime() : null;
    }
  };

  const firstValue = pick(first);
  const secondValue = pick(second);
  let result = 0;
  if (firstValue === null && secondValue === null) {
    result = 0;
  } else if (firstValue === null) {
    result = 1;
  } else if (secondValue === null) {
    result = -1;
  } else if (typeof firstValue === 'string') {
    result = factor * firstValue.localeCompare(secondValue, 'vi');
  } else {
    result = factor * (firstValue - secondValue);
  }
  if (result !== 0) return result;
  return String(first.id || first.studentId).localeCompare(
    String(second.id || second.studentId)
  );
}

async function getExamResults(
  examId,
  teacherId,
  { page, limit, search, status, classId, sort = 'startedAt', dir = 'desc' }
) {
  const exam = await assertExamOwner(examId, teacherId);
  await finalizeExpiredAttempts({ examId });
  const examClassIds = getExamClassIds(exam);
  if (classId && !examClassIds.includes(classId)) {
    throw new ApiError(400, 'Lớp được chọn không thuộc đề thi');
  }
  const classes = await getClassesByIds(examClassIds);
  const classStudentIds = classId ? await getClassStudentIds(classId) : null;
  const { page: safePage, limit: safeLimit, skip } = getPagination(page, limit);
  const attemptNumbers = await getAttemptNumberMap(examId);
  const withNumber = (attempt) => ({ ...attempt, attemptNumber: attemptNumbers.get(attempt.id) });
  let attempts;
  let total;

  if (status === 'NOT_STARTED') {
    const notStarted = await getNotStartedStudents(examId, examClassIds, {
      classId,
      search,
      sort,
      dir,
      skip,
      limit: safeLimit,
    });
    total = notStarted.total;
    attempts = notStarted.students.map((student) => ({
      id: null,
      examId,
      studentId: student.id,
      student,
      status: 'NOT_STARTED',
      attemptNumber: 0,
      exitCount: 0,
      startedAt: null,
      submittedAt: null,
      score: null,
      maxScore: null,
      percent: null,
    }));
  } else {
    const where = { examId };
    const statusFilter = status && status !== 'all' ? status : null;

    if (classStudentIds) where.studentId = { in: classStudentIds };
    if (statusFilter) where.status = statusFilter;
    if (search) {
      where.student = { is: { searchText: { contains: normalizeSearchText(search) } } };
    }

    if (statusFilter && sort !== 'attemptNumber') {
      [attempts, total] = await Promise.all([
        prisma.examAttempt.findMany({
          where,
          include: {
            student: { select: RESULT_STUDENT_SELECT },
          },
          orderBy: [
            (RESULT_SORT_FIELDS[sort] || RESULT_SORT_FIELDS.startedAt)(dir === 'asc' ? 'asc' : 'desc'),
            { id: 'asc' },
          ],
          skip,
          take: safeLimit,
        }),
        prisma.examAttempt.count({ where }),
      ]);
      attempts = attempts.map(withNumber);
    } else {
      // "Tất cả" phải gồm cả học sinh chưa thi, không chỉ các lượt đã có bài.
      const [rows, notStartedStudents] = await Promise.all([
        prisma.examAttempt.findMany({
          where,
          include: { student: { select: RESULT_STUDENT_SELECT } },
        }),
        statusFilter ? Promise.resolve([]) : listNotStartedStudents(examId, examClassIds, { classId, search }),
      ]);
      const merged = [
        ...rows.map(withNumber),
        ...notStartedStudents.map((student) => ({
          id: null,
          examId,
          studentId: student.id,
          student,
          status: 'NOT_STARTED',
          attemptNumber: 0,
          exitCount: 0,
          startedAt: null,
          submittedAt: null,
          score: null,
          maxScore: null,
          percent: null,
        })),
      ];
      merged.sort((first, second) => compareResultRows(first, second, sort, dir));
      total = merged.length;
      attempts = merged.slice(skip, skip + safeLimit);
    }
  }

  const gradedAttempts = await prisma.examAttempt.findMany({
    where: {
      examId,
      ...(classStudentIds ? { studentId: { in: classStudentIds } } : {}),
      status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
      score: { not: null },
      maxScore: { gt: 0 },
    },
    select: { score: true, maxScore: true },
  });
  const percentages = gradedAttempts
    .map((attempt) => (Number(attempt.score) / Number(attempt.maxScore)) * 100)
    .filter(Number.isFinite);
  const scoreValues = gradedAttempts.map((attempt) => Number(attempt.score));
  const maxScore = gradedAttempts.length
    ? Math.max(...gradedAttempts.map((attempt) => Number(attempt.maxScore)))
    : null;
  const roundedMaxScore = maxScore === null ? null : Math.round(maxScore * 100) / 100;
  const average = (values) =>
    values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const round = (value) =>
    value === null ? null : Math.round(value * 100) / 100;
  const binCount =
    roundedMaxScore === null ? 0 : Math.max(1, Math.ceil(roundedMaxScore));
  const scoreDistribution = Array.from({ length: binCount }, (_, index) => {
    const start = index;
    const end = Math.min(index + 1, roundedMaxScore);
    const isLast = index === binCount - 1;
    const count = scoreValues.filter(
      (value) => value >= start && (isLast ? value <= end : value < end)
    ).length;
    return { label: `${start}–${end}`, start, end, count };
  });
  const stats = {
    total: percentages.length,
    maxScore: roundedMaxScore,
    averageScore: round(average(scoreValues)),
    averagePercent: round(average(percentages)),
    highestScore: scoreValues.length ? Math.max(...scoreValues) : null,
    highestPercent: percentages.length ? Math.max(...percentages) : null,
    lowestScore: scoreValues.length ? Math.min(...scoreValues) : null,
    lowestPercent: percentages.length ? Math.min(...percentages) : null,
    scoreDistribution,
  };

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      accessCode: exam.accessCode,
      class: exam.class,
      classes,
    },
    items: attempts.map((attempt) => ({
      ...attempt,
      percent:
        attempt.maxScore > 0 && attempt.score !== null
          ? Math.round((attempt.score / attempt.maxScore) * 100)
          : null,
    })),
    pagination: paginationMeta(total, safePage, safeLimit),
    stats,
  };
}

async function getAttemptDetail(examId, attemptId, teacherId) {
  const exam = await assertExamOwner(examId, teacherId);
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: attemptId, examId },
    include: {
      exam: {
        select: { id: true, trueFalseScores: true },
      },
      student: {
        select: {
          id: true,
          studentCode: true,
          fullName: true,
          dateOfBirth: true,
          email: true,
        },
      },
    },
  });
  if (!attempt) {
    throw new ApiError(404, 'Không tìm thấy lượt làm bài');
  }

  const attemptQuestions = Array.isArray(attempt.questionSnapshot)
    ? attempt.questionSnapshot
    : exam.questions;
  const questionMap = new Map(attemptQuestions.map((question) => [question.id, question]));
  const storedOrder = Array.isArray(attempt.questionOrder) ? attempt.questionOrder : [];
  const orderedIds = storedOrder.length
    ? storedOrder
    : attemptQuestions.map((question) => question.id);
  const optionOrders =
    attempt.optionOrders && typeof attempt.optionOrders === 'object'
      ? attempt.optionOrders
      : {};
  const trueFalseScores = normalizeTrueFalseScores(
    attempt.trueFalseScoresSnapshot ?? attempt.exam.trueFalseScores
  );
  const answerMap = new Map(
    normalizeAnswers(attempt.answers).map((answer) => [answer.questionId, answer])
  );

  const questions = orderedIds.map((questionId, index) => {
    const question = questionMap.get(questionId);
    if (!question) {
      return {
        id: questionId,
        number: index + 1,
        missing: true,
        content: 'Câu hỏi này không còn trong đề vì đề đã được chỉnh sửa.',
        imageUrl: '',
        section: null,
        points: 0,
        options: [],
        statements: [],
        selectedOption: null,
        selectedText: null,
        correctText: null,
        selectedLabel: null,
        correctLabel: null,
        answered: false,
        isCorrect: false,
        earnedPoints: 0,
      };
    }

    const answer = answerMap.get(question.id) || {};
    const grade = gradeQuestion(question, answer, trueFalseScores);

    if (question.section === 'II') {
      const statements = normalizeStatements(question.statements).map(
        (statement, statementIndex) => {
          const selected = normalizeStatementAnswers(answer.statementAnswers)[statementIndex];
          return {
            index: statementIndex,
            content: statement.content,
            correct: statement.correct,
            selected,
            isCorrect: selected !== null && selected === statement.correct,
          };
        }
      );
      const statementAnswers = normalizeStatementAnswers(answer.statementAnswers);
      return {
        id: question.id,
        number: index + 1,
        missing: false,
        fullCredit: question.fullCredit,
        content: question.content,
        imageUrl: question.imageUrl || '',
        section: question.section,
        points: grade.maxPoints,
        options: [],
        statements,
        selectedOption: null,
        selectedText: null,
        correctText: null,
        selectedLabel: statementAnswers
          .map((value) => (value === null ? '—' : value ? 'Đúng' : 'Sai'))
          .join(' · '),
        correctLabel: statements
          .map((statement) => (statement.correct ? 'Đúng' : 'Sai'))
          .join(' · '),
        answered: grade.answered,
        isCorrect: grade.isCorrect,
        correctCount: grade.correctCount,
        earnedPoints: grade.earnedPoints,
      };
    }

    if (question.section === 'III') {
      const selectedText = normalizeShortAnswer(answer.textAnswer);
      const correctText = normalizeShortAnswer(question.correctText);
      return {
        id: question.id,
        number: index + 1,
        missing: false,
        fullCredit: question.fullCredit,
        content: question.content,
        imageUrl: question.imageUrl || '',
        section: question.section,
        points: grade.maxPoints,
        options: [],
        statements: [],
        selectedOption: null,
        selectedText,
        correctText,
        selectedLabel: selectedText || null,
        correctLabel: correctText || null,
        answered: grade.answered,
        isCorrect: grade.isCorrect,
        earnedPoints: grade.earnedPoints,
      };
    }

    const selected = Number.isInteger(answer.selectedOption)
      ? answer.selectedOption
      : null;
    const displayOrder = Array.isArray(optionOrders[question.id])
      ? optionOrders[question.id]
      : question.options.map((_, optionIndex) => optionIndex);
    const options = displayOrder
      .map((optionIndex, displayIndex) => ({
        index: optionIndex,
        label: String.fromCharCode(65 + displayIndex),
        text: question.options[optionIndex],
        isSelected: selected === optionIndex,
        isCorrect: question.correctOption === optionIndex,
      }))
      .filter((option) => option.text !== undefined);
    const selectedOption = options.find((option) => option.isSelected) || null;
    const correctOption = options.find((option) => option.isCorrect) || null;
    return {
      id: question.id,
      number: index + 1,
      missing: false,
      fullCredit: question.fullCredit,
      content: question.content,
      imageUrl: question.imageUrl || '',
      section: question.section,
      points: grade.maxPoints,
      options,
      statements: [],
      selectedOption: selected,
      selectedText: null,
      correctText: null,
      selectedLabel: selectedOption?.label || null,
      correctLabel: correctOption?.label || null,
      answered: grade.answered,
      isCorrect: grade.isCorrect,
      earnedPoints: grade.earnedPoints,
    };
  });
  const answeredCount = questions.filter((question) => question.answered).length;
  const computedCorrect = questions.filter((question) => question.isCorrect).length;
  const totalPoints = calculateTotals(attemptQuestions, trueFalseScores).totalPoints;
  const maxScore = attempt.maxScore ?? totalPoints;
  const percent =
    maxScore > 0 && attempt.score !== null
      ? Math.round((attempt.score / maxScore) * 100)
      : null;

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      sectionTitles: exam.sectionTitles || {},
    },
    student: attempt.student,
    attempt: {
      id: attempt.id,
      attemptNumber: await getAttemptNumber(attempt),
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      score: attempt.score,
      maxScore,
      correctCount: attempt.correctCount ?? computedCorrect,
      percent,
      exitCount: attempt.exitCount || 0,
      questionCount: questions.length,
      answeredCount,
    },
    questions,
  };
}

async function deleteAttempt(examId, attemptId, teacherId) {
  const exam = await assertExamOwner(examId, teacherId);
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: attemptId, examId },
    select: {
      id: true,
      examId: true,
      studentId: true,
      startedAt: true,
      status: true,
      student: { select: { id: true, studentCode: true, fullName: true } },
    },
  });
  if (!attempt) {
    throw new ApiError(404, 'Không tìm thấy lượt làm bài');
  }

  const attemptNumber = await getAttemptNumber(attempt);
  await prisma.examAttempt.delete({ where: { id: attempt.id } });

  return {
    id: attempt.id,
    attemptNumber,
    status: attempt.status,
    student: attempt.student,
    title: exam.title,
  };
}

async function regradeExamAttempts(examId, teacherId) {
  const exam = await assertExamOwner(examId, teacherId);
  const regraded = await regradeAttemptsData(examId);
  return { regraded, title: exam.title };
}

module.exports = {
  assertExamOwner,
  listExams,
  getExam,
  createExam,
  updateExam,
  deleteExam,
  getExamResults,
  regradeExamAttempts,
  getAttemptDetail,
  deleteAttempt,
  decorateExam,
  examInclude,
  classSelect,
};
