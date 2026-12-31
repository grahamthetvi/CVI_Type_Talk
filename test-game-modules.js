/**
 * Unit tests for the rules of the Letters, Colors, and Catch games.
 * Run: node test-game-modules.js
 */
const fs = require('fs');
const vm = require('vm');

let locale = 'en';
const context = {
    console: console,
    Math: Math,
    Date: Date,
    CVII18n: { t(path) { return path; }, get current() { return locale; } }
};
vm.createContext(context);
['games.js', 'games-letters.js', 'games-colors.js', 'games-catch.js'].forEach(function (file) {
    vm.runInContext(fs.readFileSync('./js/' + file, 'utf8'), context);
});
const { CVIGames, CVILettersGame, CVIColorsGame, CVICatchGame } = context;

function assert(condition, message) {
    if (!condition) throw new Error('FAIL: ' + message);
}

// Every game has a screen, a menu button, a focus target, and a name in English.
const html = fs.readFileSync('./index.html', 'utf8');
const en = JSON.parse(fs.readFileSync('./locales/en.json', 'utf8'));
Object.keys(CVIGames.GAMES).forEach(function (id) {
    const game = CVIGames.GAMES[id];
    [game.screen, game.focus, 'games-choice-' + id].forEach(function (elementId) {
        assert(html.indexOf('id="' + elementId + '"') !== -1, id + ' needs #' + elementId);
    });
    assert(html.indexOf('data-game="' + id + '"') !== -1, id + ' is on the menu');
    assert(typeof en.games[game.title.replace('games.', '')] === 'string', id + ' has a name');
});

// Shuffling keeps every item and never repeats the last one first.
for (let i = 0; i < 200; i++) {
    const list = CVIGames.shuffled(['a', 'b', 'c'], 'a');
    assert(list.slice().sort().join('') === 'abc', 'shuffle keeps each item once');
    assert(list[0] !== 'a', 'shuffle does not repeat');
}

// Letters
const sizes = { en: 26, es: 27, fr: 26, ar: 28 };
Object.keys(sizes).forEach(function (code) {
    locale = code;
    const letters = CVILettersGame.alphabet();
    assert(letters.length === sizes[code] && new Set(letters).size === sizes[code], code + ' alphabet');
});
CVILettersGame.letter = 'ñ';
assert(CVILettersGame.isRight('Ñ') && CVILettersGame.isRight('ñ'), 'capital or small letter');
assert(!CVILettersGame.isRight('n'), 'n is not ñ');
assert(CVILettersGame.show('c') === 'C', 'letters look like the keycaps');

// Colors
Object.keys(CVIColorsGame.COLORS).forEach(function (color) {
    const partners = CVIColorsGame.PARTNERS[color];
    assert(partners.length > 0 && partners.indexOf(color) === -1, color + ' has other colors beside it');
    partners.forEach(function (other) {
        assert(CVIColorsGame.COLORS[other], other + ' is a color');
        assert([color, other].sort().join() !== 'green,red', 'red and green are not paired');
    });
    ['en', 'es', 'fr', 'ar'].forEach(function (code) {
        const names = JSON.parse(fs.readFileSync('./locales/' + code + '.json', 'utf8')).games.colorNames;
        assert(names[color], code + ' names ' + color);
    });
});

// Catch
assert(CVICatchGame.zone(0.5, 'right', 1000) === 'in', 'middle is in the ring');
assert(CVICatchGame.zone(0.43, 'right', 1000) === 'in', 'near the edge of the ring counts');
assert(CVICatchGame.zone(0.4, 'right', 1000) === 'early', 'moving right, left of the ring is early');
assert(CVICatchGame.zone(0.6, 'right', 1000) === 'late', 'moving right, right of the ring is late');
assert(CVICatchGame.zone(0.6, 'left', 1000) === 'early', 'moving left, right of the ring is early');
assert(CVICatchGame.zone(0.4, 'left', 1000) === 'late', 'moving left, left of the ring is late');
assert(CVICatchGame.shownX(0.53, false) === 0.53, 'smooth movement');
assert(CVICatchGame.shownX(0.53, true) === 0.5, 'reduced motion moves in steps');

console.log('All letters, colors, and catch tests passed.');
