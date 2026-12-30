// Packs src/ into one self-contained index.html.
const fs = require('fs'), rd = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const js = ['logic.js', 'bot.js', 'art.js', 'render.js', 'audio.js', 'ui.js'].map(f => `<script>\n${rd(f)}</script>`).join('\n');
fs.writeFileSync(__dirname + '/index.html', rd('page.html').replace('<!--SCRIPTS-->', () => js));
console.log('built index.html', Math.round(fs.statSync(__dirname + '/index.html').size / 1024) + ' KB');
