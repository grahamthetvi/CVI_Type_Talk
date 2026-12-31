/**
 * Unit tests for game play history.
 * Run: node test-game-history.js
 */
const fs = require('fs');
const vm = require('vm');

const storage = {};
const en = JSON.parse(fs.readFileSync('./locales/en.json', 'utf8'));

function lookup(obj, keyPath) {
    return keyPath.split('.').reduce(function (current, key) {
        return current == null ? null : current[key];
    }, obj);
}

let clock = 1700000000000;
const notifies = [];

const context = {
    localStorage: {
        getItem(key) {
            return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
        },
        setItem(key, value) {
            storage[key] = String(value);
        },
        removeItem(key) {
            delete storage[key];
        }
    },
    Date: Date,
    Math: Math,
    console: console,
    CVII18n: {
        t(path, vars) {
            var text = lookup(en, path);
            if (typeof text !== 'string') return path;
            if (vars) {
                Object.keys(vars).forEach(function (key) {
                    text = text.split('{' + key + '}').join(String(vars[key]));
                });
            }
            return text;
        }
    },
    CVISettings: {
        getSettings() {
            return { studentName: 'Amina' };
        },
        refreshGameHistoryIfOpen() {
            notifies.push('refresh');
        }
    }
};

vm.createContext(context);
vm.runInContext(
    fs.readFileSync('./js/game-history.js', 'utf8') + '\nthis.CVIGameHistory = CVIGameHistory;',
    context
);

const history = context.CVIGameHistory;
history._now = function () {
    return clock;
};

function assert(condition, message) {
    if (!condition) throw new Error('FAIL: ' + message);
}

assert(history.median([]) === null, 'median of empty');
assert(history.median([2]) === 2, 'median of one');
assert(history.median([1, 3]) === 2, 'median of two');
assert(history.median([1, 2, 9]) === 2, 'median of three');

history.init();
assert(history.getSessions().length === 0, 'starts empty');

history.recordPopHit({ diameter: 10, x: 0.5, y: 0.5, pointer: 'mouse' });
assert(history.getSessions().length === 0, 'hit without a play is ignored');

history.startSession('drive');
assert(history.activeSession === null, 'drive is not a tracked game');

history.startSession('pop');
assert(history.activeSession.studentName === 'Amina', 'student name is copied');
assert(history.formatSessionLabel(history.activeSession).indexOf('Amina') !== -1, 'label names the student');
assert(history.formatSessionLabel(history.activeSession).indexOf('in progress') !== -1, 'open play is marked');

clock += 2000;
history.recordPopMiss({ x: 1.4, y: -0.2, pointer: 'touch' });
clock += 2000;
history.recordPopHit({ diameter: 160.4, moving: false, x: 0.5, y: 0.4, pointer: 'mouse' });
clock += 2000;
history.recordPopHit({ diameter: 140, moving: true, x: 0.2, y: 0.8, pointer: 'pen' });

let summary = history.summarize(history.activeSession);
assert(summary.hits === 2, 'two hits');
assert(summary.misses === 1, 'one miss');
assert(summary.hitPercent === 67, 'hit percent rounds');
assert(summary.firstHitMs === 4000, 'first hit counts from the start, not the miss');
assert(summary.medianHitMs === 3000, 'median gap of 4s and 2s');
assert(summary.movingHits === 1, 'moving hit counted');
assert(history.activeSession.events[0].x === 1 && history.activeSession.events[0].y === 0, 'miss point is clamped');
assert(history.activeSession.events[1].diameter === 160, 'diameter rounds to pixels');

history.recordArrowStep('left', 'key');
assert(history.activeSession.totals.steps === 0, 'arrow press is ignored during Pop');

const popDetail = history.formatDetail(history.activeSession);
assert(popDetail.indexOf('hit 1') !== -1, 'hit line');
assert(popDetail.indexOf('160px') !== -1, 'target size');
assert(popDetail.indexOf('still') !== -1, 'still target');
assert(popDetail.indexOf('moving') !== -1, 'moving target');
assert(popDetail.indexOf('mouse') !== -1, 'mouse pointer');
assert(popDetail.indexOf('miss') !== -1, 'miss line');
assert(popDetail.indexOf('67%') !== -1, 'percent in the summary');
assert(popDetail.indexOf('2 hits, 1 miss') !== -1, 'singular miss');

clock += 1000;
history.endSession();
assert(history.activeSession === null, 'play closed');
assert(notifies.length === 1, 'settings refresh once on close');
assert(history.getSessions()[0].endedAt != null, 'ended time stored');
assert(history.formatSessionLabel(history.getSessions()[0]).indexOf('in progress') === -1, 'closed play is not in progress');

clock += 500;
history.startSession('arrows');
history.recordArrowStep('left', 'key');
history.recordArrowStep('left', 'pad');
history.recordArrowStep('up', 'key');
history.recordArrowStep('sideways', 'key');
clock += 3000;
history.recordArrowStep('right', 'key');
history.recordArrowGoal();
history.recordArrowStep('down', 'pad');

summary = history.summarize(history.activeSession);
assert(summary.goals === 1, 'one goal');
assert(summary.steps === 5, 'invalid direction is ignored and the rest count');
assert(summary.medianSteps === 4, 'goal took four presses');
assert(summary.medianGoalMs === 3000, 'goal time');
assert(summary.keySteps === 3, 'keyboard presses');
assert(summary.padSteps === 2, 'on-screen presses');
assert(summary.directions.left === 2 && summary.directions.down === 1, 'direction totals');
assert(history.activeSession.openSteps === 1, 'press after the goal stays open');

const arrowDetail = history.formatDetail(history.activeSession);
assert(arrowDetail.indexOf('goal 1') !== -1, 'goal line');
assert(arrowDetail.indexOf('Left') !== -1, 'direction name');
assert(arrowDetail.indexOf('on-screen button') !== -1, 'pad source');
assert(arrowDetail.indexOf('keyboard') !== -1, 'keyboard source');
assert(arrowDetail.indexOf('Not yet at a goal: 1 press') !== -1, 'unfinished press');
assert(arrowDetail.indexOf('4 presses') !== -1, 'goal press count');

const arrowId = history.activeSession.id;
clock += 10;
history.startSession('pop');
assert(history.getSessions()[0].game === 'pop', 'new play is newest');
assert(history.getSessions().some(function (session) {
    return session.id === arrowId && session.endedAt != null;
}), 'starting another game closes the previous play');

history.recordPopHit({ diameter: 0, x: 'no', y: null, pointer: 'trackpad' });
assert(history.activeSession.events[0].pointer === 'unknown', 'unknown pointer');
assert(history.activeSession.events[0].diameter === null, 'missing size');
assert(history.activeSession.events[0].x === null, 'missing place');

history.MAX_EVENTS = 2;
history.recordPopHit({ diameter: 100, x: 0.1, y: 0.1, pointer: 'mouse' });
history.recordPopHit({ diameter: 100, x: 0.1, y: 0.1, pointer: 'mouse' });
assert(history.activeSession.events.length === 2, 'event log is capped');
assert(history.activeSession.trimmed === true, 'trimmed flag');
assert(history.activeSession.totals.hits === 3, 'totals keep every hit');
assert(history.formatDetail(history.activeSession).indexOf('Older events') !== -1, 'trim note');

const bare = history.summarize({
    game: 'pop',
    startedAt: clock,
    endedAt: clock + 1000,
    events: [
        { kind: 'hit', at: clock + 100, ms: 100, moving: false, n: 1 },
        { kind: 'miss', at: clock + 200 }
    ]
});
assert(bare.hits === 1 && bare.misses === 1 && bare.firstHitMs === 100, 'summary can be rebuilt from events');

history.MAX_SESSIONS = 2;
history.endSession();
history.startSession('pop');
history.recordPopMiss({ x: 0.1, y: 0.1, pointer: 'mouse' });
history.endSession();
history.startSession('arrows');
history.recordArrowStep('up', 'key');
history.endSession();
assert(history.getSessions().length === 2, 'only the newest plays are kept');
assert(history.getSessions()[0].game === 'arrows', 'the newest play is first');
history.MAX_SESSIONS = 50;
history.MAX_EVENTS = 400;

// A game that is opened by mistake is not a play, but a long look with no answer is.
let before = history.getSessions().length;
history.startSession('pop');
clock += 3000;
history.endSession();
assert(history.getSessions().length === before, 'a quick look is not saved');
history.startSession('pop');
clock += 30000;
history.endSession();
assert(history.getSessions().length === before + 1, 'thirty seconds without a press is saved');

// Time with the tab hidden is left out.
history.startSession('pop');
clock += 2000;
history.setPageHidden(true);
clock += 600000;
history.setPageHidden(false);
clock += 1000;
history.recordPopHit({ diameter: 100, pointer: 'mouse' });
clock += 5000;
history.recordPopHit({ diameter: 100, pointer: 'mouse' });
summary = history.summarize(history.activeSession);
assert(summary.firstHitMs === 3000, 'hidden time is not in the first hit');
assert(summary.medianHitMs === 4000, 'hidden time is used once');
assert(summary.durationMs === 8000, 'hidden time is not in the length');
history.endSession();

// Letters
history.recordRight('key');
history.startSession('letters');
history.recordRight('key');
assert(history.summarize(history.activeSession).rounds === 0, 'an answer needs a round');
history.startRound('C');
clock += 2000;
history.recordRight('key');
history.startRound('X');
clock += 1000;
history.recordWrong('Z');
history.recordWrong('S');
clock += 5000;
history.recordRight('key');
history.startRound('Q');
history.recordSkip();
history.startRound('C');
clock += 4000;
history.recordRight('key');
summary = history.summarize(history.activeSession);
assert(summary.rounds === 4 && summary.firstTry === 2, 'letters: rounds and first tries');
assert(summary.firstTryPercent === 50, 'letters: a skip is not a first try');
assert(summary.wrong === 2 && summary.skipped === 1, 'letters: wrong keys and skips');
assert(summary.medianRoundMs === 4000, 'letters: a skip has no time');
assert(summary.practice.map(function (p) { return p.item; }).join() === 'X,Q', 'letters: which need practice');
let detail = history.formatDetail(history.activeSession);
assert(detail.indexOf('X — 6.0s — wrong first: Z, S') !== -1, 'letters: wrong keys are listed');
assert(detail.indexOf('Q — skipped') !== -1, 'letters: skipped line');
assert(detail.indexOf('settingsPanel') === -1, 'letters: every label is translated');
history.startRound('B');
for (let i = 0; i < 12; i++) history.recordWrong('V');
assert(history.activeSession.round.wrong.length === history.MAX_WRONG, 'letters: listed keys are capped');
assert(history.summarize(history.activeSession).wrong === 14, 'letters: every wrong key is counted');
assert(history.formatDetail(history.activeSession).indexOf('Not finished: B') !== -1, 'letters: open round');
history.startSession('letters');
assert(history.activeSession.round.item === 'B', 'an open play goes on');
history.endSession();

// Colors
history.startSession('colors');
history.startRound('red', 'left');
history.recordRight('mouse');
history.startRound('blue', 'right');
history.recordWrong('green');
history.recordRight('touch');
history.startRound('yellow', 'right');
history.recordRight('unknown');
summary = history.summarize(history.activeSession);
assert(summary.sides.left.firstTry === 1 && summary.sides.left.rounds === 1, 'colors: left side');
assert(summary.sides.right.firstTry === 1 && summary.sides.right.rounds === 2, 'colors: right side');
detail = history.formatDetail(history.activeSession);
assert(detail.indexOf('left side 1 of 1, right side 1 of 2') !== -1, 'colors: sides line');
assert(detail.indexOf('blue (Right)') !== -1 && detail.indexOf('wrong first: green — touch') !== -1, 'colors: names');
assert(detail.indexOf('settingsPanel') === -1 && detail.indexOf('games.') === -1, 'colors: every label is translated');
history.endSession();

// Catch
history.startSession('catch');
history.recordPass({ result: 'caught', dir: 'right', early: 1, late: 0, pointer: 'key' });
history.recordPass({ result: 'off', dir: 'left', early: 1, late: 2, pointer: 'mouse' });
history.recordPass({ result: 'none', dir: 'left' });
history.recordPass({ result: 'maybe', dir: 'left' });
summary = history.summarize(history.activeSession);
assert(summary.passes === 3 && summary.caught === 1 && summary.off === 1 && summary.none === 1, 'catch: results');
assert(summary.caughtPercent === 33, 'catch: percent of all passes');
assert(summary.early === 2 && summary.late === 2, 'catch: early and late presses');
assert(summary.dirs.right.caught === 1 && summary.dirs.left.passes === 2, 'catch: directions');
assert(history.formatSessionLabel(history.activeSession).indexOf('caught 1 of 3') !== -1, 'catch: label');
assert(history.formatDetail(history.activeSession).indexOf('settingsPanel') === -1, 'catch: every label is translated');

// Another tab saved a play while this one was open.
const mine = history.activeSession;
storage[history.STORAGE_KEY] = JSON.stringify({ version: 1, sessions: [
    { id: 'other', game: 'pop', startedAt: mine.startedAt - 10, endedAt: mine.startedAt, studentName: '', events: [{ kind: 'miss', at: 1 }] }
] });
history._onStorage({ key: history.STORAGE_KEY });
history.recordPass({ result: 'none', dir: 'right' });
const both = JSON.parse(storage[history.STORAGE_KEY]).sessions;
assert(both.length === 2 && both[0].id === mine.id && both[1].id === 'other', 'both tabs are kept');
history.endSession();

history.startSession('pop');
history.recordPopHit({ diameter: 80, x: 0.3, y: 0.3, pointer: 'key' });
history.activeSession = null;
history.init();
assert(history.activeSession === null, 'a reloaded play is not left open');
assert(history.getSessions()[0].endedAt != null, 'orphaned play is closed');
assert(history.summarize(history.getSessions()[0]).hits === 1, 'orphaned hit is kept');
assert(history.formatDetail(history.getSessions()[0]).indexOf('keyboard') !== -1, 'keyboard hit');

storage[history.STORAGE_KEY] = '{';
history.init();
assert(history.getSessions().length === 0, 'corrupt storage resets');

history.startSession('pop');
history.recordPopMiss({ x: 0.1, y: 0.2, pointer: 'mouse' });
history.clearAll();
assert(history.getSessions().length === 0, 'clear removes plays');
assert(storage[history.STORAGE_KEY] == null, 'clear removes storage');
assert(notifies.length > 1, 'clear refreshes settings');

console.log('All game history tests passed.');
