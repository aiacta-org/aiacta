/**
 * ai-citation-sdk — Node.js
 * Exports: verifyWebhookSignature, processEvent, createExpressMiddleware, contentHash
 */
'use strict';
const { verifyWebhookSignature } = require('./signature');
const { processEvent }           = require('./processor');
const { createExpressMiddleware }= require('./middleware');
const { contentHash, normalizeBodyText, isValidContentHash, CONTENT_HASH_PATTERN } = require('./content-hash');

module.exports = {
  verifyWebhookSignature,
  processEvent,
  createExpressMiddleware,
  contentHash,
  normalizeBodyText,
  isValidContentHash,
  CONTENT_HASH_PATTERN,
};
