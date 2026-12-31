/**
 * Unit tests for word recording flow (display -> keyboard -> typing history).
 * Run: node test-typing-history.js
 */
const fs = require('fs');
const vm = require('vm');

const storage = {};
let clock = 1700000000000;
const context = {
    localStorage: {
        getItem(k) { return storage[k] || null; },
        setItem(k, v) { storage[k] = v; },
        removeItem(k) { delete storage[k]; }
    },
    Date: class extends Date { static now() { return clock; } },
    Math: Math,
    console: console
};
vm.createContext(context);

vm.runInContext(
    fs.readFileSync('./js/typing-history.js', 'utf8') + '\nthis.CVITypingHistory = CVITypingHistory;',
    context
);

const recorded = [];
const displayEl = { innerHTML: '', scrollTop: 0, scrollHeight: 0, appendChild() {} };
context.document = {
    getElementById(id) {
        if (id === 'text-display') return displayEl;
        if (id === 'status-text') return { textContent: '' };
        return null;
    },
    createElement() {
        return {
            id: '', className: '', textContent: '', innerHTML: '',
            setAttribute() {}, appendChild() {}, style: {}
        };
    },
    createTextNode(text) { return { textContent: text }; }
};
context.CVII18n = { t(key) { return key; } };
let studentName = '';
context.CVISettings = {
    refreshWordHistoryIfOpen() {},
    getSettings() { return { studentName: studentName, rateLimitEnabled: false, typingInterval: 150, maxKeysPerSecond: 10 }; }
};
vm.runInContext(
    fs.readFileSync('./js/keyboard.js', 'utf8') + '\nthis.CVIKeyboard = CVIKeyboard;',
    context
);
const recordWord = context.CVIKeyboard.recordWord;
context.CVIKeyboard.recordWord = function (word) {
    recordWord.call(this, word);
    recorded.push(word);
};

vm.runInContext(
    fs.readFileSync('./js/display.js', 'utf8') + '\nthis.CVIDisplay = CVIDisplay;',
    context
);

const CVIDisplay = context.CVIDisplay;
const CVITypingHistory = context.CVITypingHistory;

CVIDisplay.init();
CVITypingHistory.init();
CVITypingHistory.startSession();

function assert(cond, msg) {
    if (!cond) throw new Error('FAIL: ' + msg);
}

CVIDisplay.currentText = 'hello';
assert(CVIDisplay.handleSpace() === 'hello', 'handleSpace returns word');
assert(recorded.length === 1 && recorded[0] === 'hello', 'space records word');

CVIDisplay.currentText = 'world';
assert(CVIDisplay.commitLine() === 'world', 'commitLine returns word');
assert(recorded.length === 2 && recorded[1] === 'world', 'enter records word');

CVIDisplay.currentText = 'partial';
CVIDisplay.startTeacherMode('target');
assert(recorded.length === 3 && recorded[2] === 'partial', 'startTeacherMode records partial word');

CVIDisplay.targetWord = 'cat';
CVIDisplay.currentText = 'cat';
CVIDisplay.commitLine();
assert(recorded.length === 4 && recorded[3] === 'cat', 'teacher commitLine records word');

const before = recorded.length;
CVIDisplay.currentText = '   ';
CVIDisplay.commitLine();
CVIDisplay.handleSpace();
assert(recorded.length === before, 'whitespace-only not recorded');

const saved = JSON.parse(storage['cvi-typing-sessions']);
assert(saved.sessions[0].words.length === 4, 'four words persisted');
assert(saved.sessions[0].words[0].word === 'hello', 'first persisted word correct');
assert(typeof saved.sessions[0].words[0].wpm === 'number', 'wpm snapshot stored');

// ── Each finished word counts once ──────────────────────────────────────────
function typed() { return recorded.splice(0).join(); }
typed();
CVIDisplay.clear();
CVIDisplay.currentText = 'cat';
CVIDisplay.handleSpace();
CVIDisplay.commitLine();
assert(typed() === 'cat', 'Space and then Enter is one word');
CVIDisplay.currentText = 'cat';
CVIDisplay.handleSpace();
CVIDisplay.removeCharacter();
CVIDisplay.handleSpace();
assert(typed() === 'cat', 'retyping the space is one word');
CVIDisplay.currentText += 'cat';
CVIDisplay.handleSpace();
assert(typed() === 'cat', 'typing the word again is another word');
CVIDisplay.clear();
CVIDisplay.currentText = 'cat';
CVIDisplay.commitLine();
assert(typed() === 'cat', 'the same word after clearing is another word');

CVIDisplay.targetWord = 'house';
CVIDisplay.currentText = 'hou';
CVIDisplay.commitLine();
assert(typed() === '', 'an unfinished Teacher Mode word is not recorded');
CVIDisplay.currentText = ' ';
CVIDisplay.startTeacherMode('sun');
assert(CVIDisplay.currentText === '', 'Teacher Mode starts on an empty line');
CVIDisplay.clear();

// ── Speed counts typing time only ───────────────────────────────────────────
const keyboard = context.CVIKeyboard;
context.CVISpeech = { speakLetter() {}, speakWord() {}, speakSystem() {} };
context.CVIImages = { showImage() {}, hideImage() {} };
context.document.activeElement = null;
function press(key, repeat) {
    keyboard._handleKeyDown({ key: key, repeat: !!repeat, target: null, preventDefault() {} });
}
function typeWord(word) {
    word.split('').forEach(function (letter) { press(letter); });
    press(' ');
}
keyboard.restartSession();
keyboard.enable();
clock += 30000;
typeWord('cat');
typeWord('dog');
assert(keyboard.getWPM() === 4 && keyboard.getLPM() === 12, 'two words in thirty seconds');
keyboard.disable();
clock += 600000;
keyboard.enable();
assert(keyboard.getWPM() === 4, 'Settings and games do not lower the speed');
keyboard.setPageHidden(true);
clock += 600000;
keyboard.setPageHidden(false);
clock += 30000;
typeWord('sun');
assert(keyboard.getWPM() === 3 && keyboard.getLPM() === 9, 'three words in sixty seconds');
clock += 3600000;
assert(keyboard.getWPM() === 3, 'an idle screen does not lower the speed');
press('a');
press('a', true);
press('a', true);
assert(keyboard.letterCount === 10, 'a held key is one letter');

// ── Sessions ────────────────────────────────────────────────────────────────
CVITypingHistory.endSession(keyboard.getSessionMetrics());
assert(CVITypingHistory.getPastSessions()[0].summary.letterCount === 10, 'letters stored with the session');
let count = CVITypingHistory.sessions.length;
CVITypingHistory.startSession();
CVITypingHistory.endSession({ wpm: 0, lpm: 0, letterCount: 0 });
assert(CVITypingHistory.sessions.length === count, 'a session with no typing is not saved');
CVITypingHistory.startSession();
CVITypingHistory.endSession({ wpm: 0, lpm: 5, letterCount: 7 });
assert(CVITypingHistory.sessions.length === count + 1, 'letters without a word are saved');

keyboard.restartSession();
typeWord('hi');
studentName = 'Maya';
CVITypingHistory.applyStudentName(studentName);
assert(CVITypingHistory.activeSession.studentName === 'Maya', 'a name saved late goes on the session');
assert(CVITypingHistory.activeSession.words.length === 1, 'and the session goes on');
clock += 1000;
studentName = 'Leo';
CVITypingHistory.applyStudentName(studentName);
assert(CVITypingHistory.activeSession.studentName === 'Leo', 'another student gets a new session');
assert(CVITypingHistory.sessions[0].studentName === 'Maya' && CVITypingHistory.sessions[0].endedAt != null, 'the first student keeps theirs');
assert(keyboard.wordCount === 0, 'and the counters start again');

press('x');
CVITypingHistory.applyStudentName(studentName = 'Ana');
assert(CVITypingHistory.sessions[0].studentName === 'Leo' && CVITypingHistory.sessions[0].summary.letterCount === 1, 'letters alone also stay with their student');

CVITypingHistory.recordGameWord('van', 'drive');
const entry = CVITypingHistory.activeSession.words[0];
assert(entry.word === 'van' && entry.game === 'drive' && entry.wpm === undefined, 'a Drive word has no speed');
assert(CVITypingHistory.formatWordLine(entry).indexOf('historyGameWordLine') !== -1, 'and its own line');

const mine = CVITypingHistory.activeSession;
storage['cvi-typing-sessions'] = JSON.stringify({ version: 1, sessions: [
    { id: 'other', startedAt: mine.startedAt + 5, endedAt: mine.startedAt + 9, studentName: '', words: [{ word: 'hat', at: 1, wpm: 1, lpm: 3 }], summary: {} }
] });
CVITypingHistory._onStorage({ key: 'cvi-typing-sessions' });
typeWord('sun');
const both = JSON.parse(storage['cvi-typing-sessions']).sessions;
assert(both.length === 2 && both[0].id === 'other' && both[1].words.length === 2, 'words from two tabs are kept');

console.log('All word recording tests passed.');
