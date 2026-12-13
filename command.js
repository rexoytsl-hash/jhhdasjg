const path = require('path');

const commands = [];

function cmd(options, func) {
  const pattern = typeof options.pattern === 'string' ? options.pattern.trim().toLowerCase() : '';
  if (!pattern && typeof options.filter !== 'function') {
    throw new TypeError('A command must define a pattern or filter.');
  }
  if (typeof func !== 'function') {
    throw new TypeError(`Command "${pattern || 'filter'}" must define a handler.`);
  }
  commands.push({
    ...options,
    pattern,
    alias: Array.isArray(options.alias) ? options.alias.map(alias => String(alias).toLowerCase()) : [],
    plugin: options.filename ? path.basename(options.filename, '.js') : null,
    function: func
  });
}

module.exports = { cmd, commands };