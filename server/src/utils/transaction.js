const prisma = require('../config/prisma');

// MongoDB aborts concurrent writes to the same document. Retry the whole read/write
// transaction so decisions always use the committed state of the winning request.
async function withTransactionRetry(work, { retries = 4, timeout = 5000 } = {}) {
  for (let retry = 0; ; retry += 1) {
    try {
      return await prisma.$transaction(work, { timeout });
    } catch (error) {
      if (error.code !== 'P2034' || retry >= retries) throw error;
      // Stagger conflicting starts while the first student freezes the shared pool.
      const backoff = Math.min(1000, 25 * 2 ** retry);
      await new Promise(resolve => setTimeout(resolve, backoff + Math.random() * backoff));
    }
  }
}

module.exports = { withTransactionRetry };
