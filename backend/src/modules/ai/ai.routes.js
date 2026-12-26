const express = require('express');
const aiController = require('./ai.controller');
const { authenticate } = require('../../middlewares/auth.middleware');

const router = express.Router();

// Universal Paste & Summarize endpoint (raw text, notes, or article URL)
router.post('/summarize-text', authenticate, (req, res, next) =>
  aiController.summarizeText(req, res, next)
);

module.exports = router;
