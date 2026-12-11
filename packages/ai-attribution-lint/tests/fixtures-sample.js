'use strict';
// The sample file used throughout the tests (whitepaper §5.3 / §5.7).
module.exports = [
  'Schema-Version: 1.0',
  'Contact: licensing@example.com',
  'Allow-Purpose: RAG',
  'Disallow-Purpose: training',
  'Content-License: CC-BY-SA-4.0',
  'Reward-Tier: standard',
  'Citation-Webhook: https://webhook.invalid/ai-citations',
  '',
].join('\n');
