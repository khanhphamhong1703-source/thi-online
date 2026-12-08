const prisma = require('../config/prisma');

// MongoDB aborts concurrent writes to the same document. Retry the whole read/write
// transaction so decisions always use the committed state of the winning request.
async function withTransactionRetry(work) {
  for (let retry = 0; ; retry += 1) {
    try {
      return await prisma.$transaction(work);
    } catch (error) {
      if (error.code !== 'P2034' || retry >= 4) throw error;
    }
  }
}

module.exports = { withTransactionRetry };
