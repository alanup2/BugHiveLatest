const fs = require('fs');
const content = fs.readFileSync('C:\\src\\portfolio\\bughive\\extension\\content.js', 'utf8');
console.log('File loaded, length:', content.length);
try {
  new Function(content);
  console.log('No syntax errors detected');
} catch(e) {
  console.log('Syntax error:', e.message);
}