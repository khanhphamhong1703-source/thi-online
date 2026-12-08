const prisma = require('../../config/prisma');

// Số lượt chỉ là thứ tự hiển thị, không phải định danh của bài làm.
function numberAttempts(attempts) {
  const counters = new Map();
  const numbers = new Map();
  const ordered = [...attempts].sort((first, second) =>
    new Date(first.startedAt) - new Date(second.startedAt) || first.id.localeCompare(second.id)
  );
  for (const attempt of ordered) {
    const key = `${attempt.examId}:${attempt.studentId}`;
    const number = (counters.get(key) || 0) + 1;
    counters.set(key, number);
    numbers.set(attempt.id, number);
  }
  return attempts.map((attempt) => ({ ...attempt, attemptNumber: numbers.get(attempt.id) }));
}

async function getAttemptNumber(attempt, db = prisma) {
  return db.examAttempt.count({
    where: {
      examId: attempt.examId,
      studentId: attempt.studentId,
      OR: [
        { startedAt: { lt: attempt.startedAt } },
        { startedAt: attempt.startedAt, id: { lte: attempt.id } },
      ],
    },
  });
}

async function getAttemptNumberMap(examId) {
  const attempts = await prisma.examAttempt.findMany({
    where: { examId },
    select: { id: true, examId: true, studentId: true, startedAt: true },
  });
  return new Map(numberAttempts(attempts).map((attempt) => [attempt.id, attempt.attemptNumber]));
}

module.exports = { numberAttempts, getAttemptNumber, getAttemptNumberMap };
