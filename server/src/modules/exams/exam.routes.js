const express = require('express');
const validate = require('../../middlewares/validate');
const { uploadDocument, uploadExcel, uploadImage } = require('../../middlewares/upload');
const examController = require('./exam.controller');
const {
  createExamSchema,
  updateExamSchema,
  listExamsQuerySchema,
  examIdSchema,
  attemptDetailParamsSchema,
  resultsQuerySchema,
  exportResultsQuerySchema,
} = require('./exam.validation');

const bank = require('./bank.controller');
const {
  bankSchema, bankItemSchema, bankBatchSchema, itemParams, drawPlanSchema, correctionSchema,
} = require('./exam.validation');
const router = express.Router();

router.get('/banks', bank.list);
router.post('/banks/import/preview', uploadExcel, bank.previewImport);
router.post('/banks/import', uploadExcel, bank.importBank);
router.post('/banks', validate({ body: bankSchema }), bank.save);
router.get('/banks/:id', validate({ params: examIdSchema }), bank.get);
router.get('/banks/:id/export', validate({ params: examIdSchema }), bank.exportBank);
router.patch('/banks/:id', validate({ params: examIdSchema, body: bankSchema }), bank.save);
router.delete('/banks/:id', validate({ params: examIdSchema }), bank.remove);
router.post('/banks/:id/items', validate({ params: examIdSchema, body: bankBatchSchema }), bank.changeItems);
router.post(
  '/banks/:id/items/import',
  validate({ params: examIdSchema, body: bankBatchSchema }),
  bank.importItems
);
router.patch('/banks/:id/items/:itemId', validate({ params: itemParams, body: bankItemSchema }), bank.changeItems);
router.delete('/banks/:id/items/:itemId', validate({ params: itemParams }), bank.changeItems);
router.post('/draw', validate({ body: drawPlanSchema }), bank.preview);
router.post('/:id/draw', validate({ params: examIdSchema }), bank.preview);
router.patch('/:id/keys', validate({ params: examIdSchema, body: correctionSchema }), bank.correct);
router.post('/:id/keys/:itemId/regrade', validate({ params: itemParams }), bank.regradeQuestion);

router.get('/', validate({ query: listExamsQuerySchema }), examController.listExams);
router.post('/', validate({ body: createExamSchema }), examController.createExam);
router.post('/import-text', uploadDocument, examController.importText);
router.post('/images', uploadImage, examController.uploadQuestionImage);
router.get('/:id', validate({ params: examIdSchema }), examController.getExam);
router.patch(
  '/:id',
  validate({ params: examIdSchema, body: updateExamSchema }),
  examController.updateExam
);
router.post(
  '/:id/regrade',
  validate({ params: examIdSchema }),
  examController.regradeExamAttempts
);
router.delete('/:id', validate({ params: examIdSchema }), examController.deleteExam);
router.get(
  '/:id/attempts',
  validate({ params: examIdSchema, query: resultsQuerySchema }),
  examController.getResults
);
router.get(
  '/:id/attempts/:attemptId',
  validate({ params: attemptDetailParamsSchema }),
  examController.getAttemptDetail
);
router.delete(
  '/:id/attempts/:attemptId',
  validate({ params: attemptDetailParamsSchema }),
  examController.deleteAttempt
);
router.get(
  '/:id/results/export',
  validate({ params: examIdSchema, query: exportResultsQuerySchema }),
  examController.exportResults
);

module.exports = router;
