'use strict';
const { run } = require('../lib/adapter');
module.exports = (req, res) => run('public', req, res);
