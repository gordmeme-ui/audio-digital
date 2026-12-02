const fs = require('fs');
const code = fs.readFileSync('backend/index.js', 'utf8');
try {
  // Basic syntax check - just ensure it can be parsed as JS
  new Function(code);
  console.log('OK: backend/index.js syntactically valid');
} catch (e) {
  console.error('SYNTAX ERROR:', e.message);
}