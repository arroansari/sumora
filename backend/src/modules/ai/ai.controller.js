const { z } = require('zod');
const textSummarizerService = require('./text-summarizer.service');
const ocrSummarizerService = require('./ocr-summarizer.service');
const docSummarizerService = require('./doc-summarizer.service');

const summarizeTextSchema = z
  .object({
    text: z
      .string()
      .max(300000, 'Text exceeds the 300,000 character limit (~50,000 words).')
      .optional(),
    url: z.string().max(2048).optional(),
    style: z.enum(['tldr', 'bullets', 'actions', 'eli5']).optional().default('tldr'),
  })
  .refine(
    (val) => Boolean((val.text && val.text.trim().length > 0) || (val.url && val.url.trim().length > 0)),
    { message: 'Please provide either text or an article URL to summarize.' }
  );

const ocrSummarizeSchema = z.object({
  images: z
    .array(
      z.object({
        base64: z.string().min(16, 'Image data is required.'),
        mimeType: z.string().min(3, 'Image mimeType is required.'),
      })
    )
    .min(1, 'Please select or capture at least 1 photo or screenshot.')
    .max(5, 'You can scan up to 5 pages at once.'),
  style: z.enum(['tldr', 'bullets', 'actions', 'eli5']).optional().default('tldr'),
  language: z.string().max(40).optional().default('Auto'),
});

const docSummarizeSchema = z.object({
  base64: z.string().min(8, 'Document data is required.'),
  mimeType: z.string().optional().default('application/pdf'),
  fileName: z.string().max(260).optional().default('Document.pdf'),
  style: z.enum(['tldr', 'bullets', 'actions', 'eli5']).optional().default('tldr'),
  focus: z.enum(['all', 'executive', 'risks', 'data']).optional().default('all'),
});

class AIController {
  async summarizeText(req, res, next) {
    try {
      const parsed = summarizeTextSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid request payload',
        });
      }

      const result = await textSummarizerService.summarize(parsed.data);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      if (err?.statusCode === 400) {
        return res.status(400).json({
          success: false,
          message: err.message,
        });
      }
      return next(err);
    }
  }

  async ocrSummarize(req, res, next) {
    try {
      const parsed = ocrSummarizeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid OCR request payload',
        });
      }

      const result = await ocrSummarizerService.summarizeImages(parsed.data);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      if (err?.statusCode === 400 || err?.statusCode === 502) {
        return res.status(err.statusCode).json({
          success: false,
          message: err.message,
        });
      }
      return next(err);
    }
  }

  async docSummarize(req, res, next) {
    try {
      const parsed = docSummarizeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid document request payload',
        });
      }

      const result = await docSummarizerService.summarizeDocument(parsed.data);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      if (err?.statusCode === 400 || err?.statusCode === 502) {
        return res.status(err.statusCode).json({
          success: false,
          message: err.message,
        });
      }
      return next(err);
    }
  }
}

module.exports = new AIController();
