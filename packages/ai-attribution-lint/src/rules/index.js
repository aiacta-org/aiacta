/** Aggregates all validation rules. Output order is decided by runner.js (whitepaper field order). */
'use strict';
module.exports = [
  require('./syntax'),
  require('./schema-version'),
  require('./contact'),
  require('./purpose'),
  require('./spdx-license'),
  require('./webhook-reachability'),
  require('./reward-tier'),
  require('./field-formats'),
  require('./robots-txt-conflict'),
];
