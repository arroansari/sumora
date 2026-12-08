const express = require('express');
const transcriptController = require('./transcript.controller');
const { authenticate } = require('../../middlewares/auth.middleware');
const { transcriptLimiter, summarizeLimiter } = require('../../middlewares/rateLimiter');

const router = express.Router();

// GET transcript for video (capped to 10/day per user)
router.get('/:videoId', authenticate, transcriptLimiter, (req, res, next) =>
  transcriptController.getTranscript(req, res, next)
);

// POST background transcript prefetch (does not consume daily transcript quota)
router.post('/:videoId/prefetch', authenticate, (req, res, next) =>
  transcriptController.prefetchTranscript(req, res, next)
);

// POST user-provided transcript fallback (consumes daily summarization quota)
router.post('/:videoId', authenticate, summarizeLimiter, (req, res, next) =>
  transcriptController.submitTranscript(req, res, next)
);

module.exports = router;

