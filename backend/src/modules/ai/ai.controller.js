const { z } = require('zod');
const textSummarizerService = require('./text-summarizer.service');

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
}

module.exports = new AIController();
