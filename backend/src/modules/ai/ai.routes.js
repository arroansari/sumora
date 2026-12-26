const express = require('express');
const aiController = require('./ai.controller');
const { authenticate } = require('../../middlewares/auth.middleware');

const router = express.Router();

// Dedicated larger JSON parsers only for base64 media uploads
const ocrBodyParser = express.json({ limit: '12mb' });
const docBodyParser = express.json({ limit: '16mb' });

// Universal Paste & Summarize endpoint (raw text, notes, or article URL)
router.post('/summarize-text', authenticate, (req, res, next) =>
  aiController.summarizeText(req, res, next)
);

// Multimodal Photo & Screenshot OCR + Summarize endpoint (1–5 images)
router.post('/ocr-summarize', authenticate, ocrBodyParser, (req, res, next) =>
  aiController.ocrSummarize(req, res, next)
);

// Native PDF & Documents (TXT, MD, CSV) Summarize endpoint (up to 10 MB)
router.post('/doc-summarize', authenticate, docBodyParser, (req, res, next) =>
  aiController.docSummarize(req, res, next)
);

module.exports = router;
