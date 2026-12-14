'use strict';
const { run } = require('../lib/adapter');
module.exports = (req, res) => run('login', req, res);
