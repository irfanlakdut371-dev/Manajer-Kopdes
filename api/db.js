'use strict';
const { run } = require('../lib/adapter');
module.exports = (req, res) => run('db', req, res);
