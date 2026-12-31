/**
 * CVI Type Talker - Game History
 * Persists game plays in localStorage for teacher review.
 * Drive is a typing game: its words go to the typing history.
 *
 * Pop records hits and misses, Arrows records presses and goals. Letters and Colors
 * share one record, a round: what was asked, each wrong choice, and the time to the
 * right one. Catch records one pass of the circle at a time.
 */
const CVIGameHistory = {
    STORAGE_KEY: 'cvi-game-sessions',
    VERSION: 1,
    MAX_SESSIONS: 50,
    MAX_EVENTS: 400,
    MAX_WRONG: 8, // wrong choices listed for one round; the count includes the rest
    TRACKED: ['pop', 'arrows', 'letters', 'colors', 'catch'],
    /** A game that is opened and left again this quickly, with no input, is not a play. */
    MIN_UNTOUCHED_MS: 10000,

    sessions: [],
    activeSession: null,
    _hiddenAt: null,

    init() {
        this._load();
        this._finalizeOrphanedSessions();
        if (typeof window !== 'undefined' && window.addEventListener) {
            var self = this;
            window.addEventListener('storage', function (event) {
                self._onStorage(event);
            });
        }
    },

    isTracked(game) {
        return this.TRACKED.indexOf(game) !== -1;
    },

    /**
     * Begin a play. An in-progress play of the same game is kept.
     */
    startSession(game) {
        if (!this.isTracked(game)) return;
        if (this.activeSession && this.activeSession.game === game) return;
        this.endSession();

        var studentName = '';
        if (typeof CVISettings !== 'undefined' && CVISettings.getSettings) {
            studentName = CVISettings.getSettings().studentName || '';
        }

        var now = this._now();
        this.activeSession = {
            id: now + '-' + Math.random().toString(36).slice(2, 8),
            game: game,
            startedAt: now,
            endedAt: null,
            studentName: studentName,
            lastSuccessAt: null,
            lastInputAt: null,
            pausedMs: 0,
            gapPausedMs: 0,
            openSteps: 0,
            openDirections: { left: 0, right: 0, up: 0, down: 0 },
            trimmed: false,
            events: [],
            totals: this._freshTotals()
        };
        this.sessions.unshift(this.activeSession);
    },

    /**
     * Time with the tab hidden is not playing time. It is left out of the play's length
     * and out of the time to the next hit, goal, or answer.
     */
    setPageHidden(hidden) {
        if (hidden) {
            if (this._hiddenAt == null) this._hiddenAt = this._now();
            return;
        }
        if (this._hiddenAt == null) return;
        var away = this._now() - this._hiddenAt;
        this._hiddenAt = null;
        var session = this.activeSession;
        if (!session) return;
        session.pausedMs += away;
        session.gapPausedMs += away;
        if (session.round) session.round.pausedMs += away;
    },

    /** Milliseconds of play since the last hit or goal, or since the start. */
    _gap(session, now) {
        var prev = session.lastSuccessAt != null ? session.lastSuccessAt : session.startedAt;
        var ms = Math.max(0, now - prev - (session.gapPausedMs || 0));
        session.lastSuccessAt = now;
        session.gapPausedMs = 0;
        return ms;
    },

    /**
     * A click that landed on the Pop circle.
     * info: { diameter, moving, x, y, pointer }
     */
    recordPopHit(info) {
        var session = this.activeSession;
        if (!session || session.game !== 'pop') return;
        info = info || {};
        var now = this._now();
        var ms = this._gap(session, now);
        var totals = this._ensureTotals(session);
        totals.hits += 1;
        if (totals.firstHitMs == null) totals.firstHitMs = ms;
        if (info.moving) totals.movingHits += 1;
        this._pushSample(totals.hitGaps, ms);
        this._push({
            kind: 'hit',
            at: now,
            ms: ms,
            n: totals.hits,
            diameter: this._diameter(info.diameter),
            moving: !!info.moving,
            x: this._ratio(info.x),
            y: this._ratio(info.y),
            pointer: this._pointer(info.pointer)
        });
    },

    /**
     * A click in the Pop field that missed the circle.
     * info: { x, y, pointer }
     */
    recordPopMiss(info) {
        var session = this.activeSession;
        if (!session || session.game !== 'pop') return;
        info = info || {};
        var totals = this._ensureTotals(session);
        totals.misses += 1;
        this._push({
            kind: 'miss',
            at: this._now(),
            x: this._ratio(info.x),
            y: this._ratio(info.y),
            pointer: this._pointer(info.pointer)
        });
    },

    /**
     * One arrow-key or on-screen pad press. input is 'key' or 'pad'.
     */
    recordArrowStep(dir, input) {
        var session = this.activeSession;
        if (!session || session.game !== 'arrows') return;
        if (dir !== 'left' && dir !== 'right' && dir !== 'up' && dir !== 'down') return;
        var source = input === 'pad' ? 'pad' : 'key';
        var totals = this._ensureTotals(session);
        totals.steps += 1;
        if (source === 'pad') totals.padSteps += 1;
        else totals.keySteps += 1;
        totals.directions[dir] += 1;
        session.openSteps = (session.openSteps || 0) + 1;
        if (!session.openDirections) {
            session.openDirections = { left: 0, right: 0, up: 0, down: 0 };
        }
        session.openDirections[dir] += 1;
        this._push({
            kind: 'step',
            at: this._now(),
            dir: dir,
            input: source
        });
    },

    /**
     * The arrow player reached the red ring. Counts presses since the previous goal.
     */
    recordArrowGoal() {
        var session = this.activeSession;
        if (!session || session.game !== 'arrows') return;
        var now = this._now();
        var ms = this._gap(session, now);
        var totals = this._ensureTotals(session);
        totals.goals += 1;
        var steps = session.openSteps || 0;
        var dirs = session.openDirections || { left: 0, right: 0, up: 0, down: 0 };
        this._pushSample(totals.goalGaps, ms);
        this._pushSample(totals.goalSteps, steps);
        session.openSteps = 0;
        session.openDirections = { left: 0, right: 0, up: 0, down: 0 };
        this._push({
            kind: 'goal',
            at: now,
            ms: ms,
            n: totals.goals,
            steps: steps,
            directions: {
                left: dirs.left || 0,
                right: dirs.right || 0,
                up: dirs.up || 0,
                down: dirs.down || 0
            }
        });
    },

    /**
     * Show a new letter or color. side is 'left' or 'right' when the place matters.
     */
    startRound(item, side) {
        var session = this.activeSession;
        if (!session || !this._usesRounds(session.game)) return;
        var now = this._now();
        session.round = {
            item: item,
            side: side === 'left' || side === 'right' ? side : null,
            at: now,
            // If the tab is hidden now, only the hidden time from here on is left out
            pausedMs: this._hiddenAt == null ? 0 : this._hiddenAt - now,
            wrong: [],
            wrongCount: 0
        };
    },

    /** A wrong key or a wrong color. The round stays open. */
    recordWrong(choice) {
        var session = this.activeSession;
        if (!session || !session.round) return;
        session.round.wrongCount += 1;
        if (session.round.wrong.length < this.MAX_WRONG) session.round.wrong.push(String(choice));
        this._roundTotals(session).wrong += 1;
        session.lastInputAt = this._now();
        this._save();
    },

    /** The right key or color. input is a pointer type or 'key'. */
    recordRight(input) {
        this._closeRound(false, input);
    },

    /** The letter was passed over. It does not count as found, and has no time. */
    recordSkip() {
        this._closeRound(true, null);
    },

    _closeRound(skipped, input) {
        var session = this.activeSession;
        if (!session || !session.round) return;
        var round = session.round;
        session.round = null;
        var now = this._now();
        var totals = this._roundTotals(session);
        var ms = skipped ? null : Math.max(0, now - round.at - round.pausedMs);
        var firstTry = !skipped && round.wrongCount === 0;
        totals.rounds += 1;
        if (skipped) totals.skipped += 1;
        else this._pushSample(totals.gaps, ms);
        if (firstTry) totals.firstTry += 1;
        var item = totals.items[round.item] || (totals.items[round.item] = { rounds: 0, firstTry: 0 });
        item.rounds += 1;
        if (firstTry) item.firstTry += 1;
        if (round.side) {
            totals.sides[round.side].rounds += 1;
            if (firstTry) totals.sides[round.side].firstTry += 1;
        }
        this._push({
            kind: 'round',
            at: now,
            n: totals.rounds,
            item: round.item,
            side: round.side,
            ms: ms,
            wrong: round.wrong,
            wrongCount: round.wrongCount,
            skipped: skipped,
            pointer: skipped ? null : this._pointer(input)
        });
    },

    /**
     * One trip of the Catch circle across the field.
     * info: { result: 'caught' | 'off' | 'none', dir: 'left' | 'right', early, late, pointer }
     */
    recordPass(info) {
        var session = this.activeSession;
        if (!session || session.game !== 'catch' || !info) return;
        if (info.result !== 'caught' && info.result !== 'off' && info.result !== 'none') return;
        var totals = this._passTotals(session);
        var dir = info.dir === 'left' ? 'left' : 'right';
        var early = info.early || 0;
        var late = info.late || 0;
        totals[info.result] += 1;
        totals.early += early;
        totals.late += late;
        totals.dirs[dir].passes += 1;
        if (info.result === 'caught') totals.dirs[dir].caught += 1;
        this._push({
            kind: 'pass',
            at: this._now(),
            n: totals.caught + totals.off + totals.none,
            result: info.result,
            dir: dir,
            early: early,
            late: late,
            pointer: info.result === 'none' ? null : this._pointer(info.pointer)
        });
    },

    endSession() {
        var session = this.activeSession;
        if (!session) return;
        this.setPageHidden(false);
        session.endedAt = this._now();
        this.activeSession = null;
        if (this._untouched(session) && this._duration(session) < this.MIN_UNTOUCHED_MS) {
            this.sessions = this.sessions.filter(function (s) { return s !== session; });
            return;
        }
        this._pruneSessions();
        this._save();
        this._notify();
    },

    _untouched(session) {
        return !(session.events && session.events.length) &&
            !(session.round && session.round.wrongCount);
    },

    _usesRounds(game) {
        return game === 'letters' || game === 'colors';
    },

    /**
     * Saved plays, newest first, including one that is still open.
     */
    getSessions() {
        var self = this;
        return this.sessions.filter(function (session) {
            return session && self.isTracked(session.game);
        });
    },

    clearAll() {
        this.sessions = [];
        this.activeSession = null;
        try {
            localStorage.removeItem(this.STORAGE_KEY);
        } catch (e) {
            console.error('Failed to clear game history:', e);
        }
        this._notify();
    },

    /**
     * Counts and timing for a play. Uses stored totals so a trimmed event log
     * still reports the full play.
     */
    summarize(session) {
        if (!session) return this._summaryFromTotals(this._emptySession());
        if (!session.totals) session.totals = this._totalsFromEvents(session);
        return this._summaryFromTotals(session);
    },

    median(values) {
        if (!values || !values.length) return null;
        var copy = values.slice().sort(function (a, b) { return a - b; });
        var mid = Math.floor(copy.length / 2);
        if (copy.length % 2) return copy[mid];
        return (copy[mid - 1] + copy[mid]) / 2;
    },

    formatSessionLabel(session) {
        var summary = this.summarize(session);
        var name = session.studentName ? ' — ' + session.studentName : '';
        var label;
        if (this._usesRounds(session.game)) {
            label = this._t('settingsPanel.labelsAndControls.gameHistoryRoundOption', {
                date: this._formatDate(session.startedAt),
                game: this._gameName(session.game),
                rounds: this._plural(summary.rounds, 'gameHistoryRoundOne', 'gameHistoryRounds'),
                percent: this._formatPercent(summary.firstTryPercent),
                name: name
            });
        } else if (session.game === 'catch') {
            label = this._t('settingsPanel.labelsAndControls.gameHistoryCatchOption', {
                date: this._formatDate(session.startedAt),
                game: this._gameName(session.game),
                caught: String(summary.caught),
                passes: String(summary.passes),
                name: name
            });
        } else if (session.game === 'arrows') {
            label = this._t('settingsPanel.labelsAndControls.gameHistoryArrowOption', {
                date: this._formatDate(session.startedAt),
                game: this._gameName(session.game),
                goals: this._plural(summary.goals, 'gameHistoryGoalOne', 'gameHistoryGoals'),
                presses: this._plural(summary.steps, 'gameHistoryPressOne', 'gameHistoryPresses'),
                name: name
            });
        } else {
            label = this._t('settingsPanel.labelsAndControls.gameHistoryPopOption', {
                date: this._formatDate(session.startedAt),
                game: this._gameName(session.game),
                hits: this._plural(summary.hits, 'gameHistoryHitOne', 'gameHistoryHits'),
                misses: this._plural(summary.misses, 'gameHistoryMissOne', 'gameHistoryMisses'),
                name: name
            });
        }
        if (session.endedAt == null) {
            label += this._t('settingsPanel.labelsAndControls.gameHistoryInProgress');
        }
        return label;
    },

    formatDetail(session) {
        if (!session) return '';
        var summary = this.summarize(session);
        var lines = [];
        var game = this._gameName(session.game);
        if (this._usesRounds(session.game)) {
            this._roundLines(session, summary, lines);
        } else if (session.game === 'catch') {
            this._passLines(session, summary, lines);
        } else if (session.game === 'arrows') {
            var dirs = summary.directions;
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryArrowSummary', {
                game: game,
                goals: this._plural(summary.goals, 'gameHistoryGoalOne', 'gameHistoryGoals'),
                presses: this._plural(summary.steps, 'gameHistoryPressOne', 'gameHistoryPresses'),
                duration: this._formatGap(summary.durationMs),
                medianPresses: this._pluralCount(summary.medianSteps, 'gameHistoryPressOne', 'gameHistoryPresses'),
                medianTime: this._formatGap(summary.medianGoalMs)
            }));
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryDirections', {
                left: String(dirs.left),
                right: String(dirs.right),
                up: String(dirs.up),
                down: String(dirs.down)
            }));
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryInput', {
                key: String(summary.keySteps),
                pad: String(summary.padSteps)
            }));
        } else {
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryPopSummary', {
                game: game,
                hits: this._plural(summary.hits, 'gameHistoryHitOne', 'gameHistoryHits'),
                misses: this._plural(summary.misses, 'gameHistoryMissOne', 'gameHistoryMisses'),
                percent: this._formatPercent(summary.hitPercent),
                duration: this._formatGap(summary.durationMs),
                first: this._formatGap(summary.firstHitMs),
                median: this._formatGap(summary.medianHitMs),
                moving: String(summary.movingHits)
            }));
        }
        if (session.trimmed) {
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryTrimmed'));
        }
        var events = session.events || [];
        for (var i = 0; i < events.length; i++) {
            var line = this._formatEvent(events[i], session);
            if (line) lines.push(line);
        }
        if (session.round && session.round.wrongCount > 0) {
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryRoundOpen', {
                item: this._itemName(session, session.round.item),
                wrong: this._wrongList(session, session.round)
            }));
        }
        if (session.game === 'arrows' && session.openSteps > 0) {
            var open = session.openDirections || { left: 0, right: 0, up: 0, down: 0 };
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryTrailing', {
                presses: this._plural(session.openSteps, 'gameHistoryPressOne', 'gameHistoryPresses'),
                left: String(open.left || 0),
                right: String(open.right || 0),
                up: String(open.up || 0),
                down: String(open.down || 0)
            }));
        }
        return lines.join('\n');
    },

    _roundLines(session, summary, lines) {
        lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryRoundSummary', {
            game: this._gameName(session.game),
            rounds: this._plural(summary.rounds, 'gameHistoryRoundOne', 'gameHistoryRounds'),
            first: String(summary.firstTry),
            percent: this._formatPercent(summary.firstTryPercent),
            wrong: String(summary.wrong),
            duration: this._formatGap(summary.durationMs),
            median: this._formatGap(summary.medianRoundMs)
        }));
        if (summary.skipped > 0) {
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistorySkippedCount', {
                n: String(summary.skipped)
            }));
        }
        if (session.game === 'colors') {
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistorySides', {
                left: String(summary.sides.left.firstTry),
                leftAll: String(summary.sides.left.rounds),
                right: String(summary.sides.right.firstTry),
                rightAll: String(summary.sides.right.rounds)
            }));
        }
        if (summary.practice.length > 0) {
            var self = this;
            lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryPractice', {
                items: summary.practice.map(function (entry) {
                    return self._itemName(session, entry.item) + ' ' + entry.firstTry + '/' + entry.rounds;
                }).join(', ')
            }));
        }
    },

    _passLines(session, summary, lines) {
        lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryCatchSummary', {
            game: this._gameName(session.game),
            caught: String(summary.caught),
            passes: String(summary.passes),
            percent: this._formatPercent(summary.caughtPercent),
            off: String(summary.off),
            none: String(summary.none),
            duration: this._formatGap(summary.durationMs)
        }));
        lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryCatchPresses', {
            early: String(summary.early),
            late: String(summary.late)
        }));
        lines.push(this._t('settingsPanel.labelsAndControls.gameHistoryCatchDirections', {
            right: String(summary.dirs.right.caught),
            rightAll: String(summary.dirs.right.passes),
            left: String(summary.dirs.left.caught),
            leftAll: String(summary.dirs.left.passes)
        }));
    },

    /** The name a teacher reads: the letter itself, or the color in the current language. */
    _itemName(session, item) {
        if (session.game === 'colors') return this._t('games.colorNames.' + item);
        return item;
    },

    _wrongList(session, round) {
        var self = this;
        var names = (round.wrong || []).map(function (choice) {
            return self._itemName(session, choice);
        });
        if (round.wrongCount > names.length) names.push('…');
        return names.join(', ');
    },

    _formatRound(entry, session, time) {
        var item = this._itemName(session, entry.item);
        if (entry.side) item += ' (' + this._dirLabel(entry.side) + ')';
        var vars = {
            time: time,
            n: String(entry.n || ''),
            item: item,
            gap: this._formatGap(entry.ms),
            // Letters is always the keyboard, so only Colors says how the choice was made
            how: session.game === 'colors' && entry.pointer !== 'unknown'
                ? ' — ' + this._pointerLabel(entry.pointer)
                : '',
            wrong: this._wrongList(session, entry) || this._none()
        };
        var key = 'gameHistoryRoundFirst';
        if (entry.skipped) key = 'gameHistoryRoundSkipped';
        else if (entry.wrongCount > 0) key = 'gameHistoryRoundLater';
        return this._t('settingsPanel.labelsAndControls.' + key, vars);
    },

    _formatPass(entry, time) {
        var keys = { caught: 'gameHistoryPassCaught', off: 'gameHistoryPassOff', none: 'gameHistoryPassNone' };
        return this._t('settingsPanel.labelsAndControls.' + (keys[entry.result] || keys.none), {
            time: time,
            n: String(entry.n || ''),
            dir: this._dirLabel(entry.dir),
            early: String(entry.early || 0),
            late: String(entry.late || 0),
            pointer: this._pointerLabel(entry.pointer)
        });
    },

    _formatEvent(entry, session) {
        if (!entry || !entry.kind) return '';
        var time = this._formatTime(entry.at);
        if (entry.kind === 'round') return this._formatRound(entry, session, time);
        if (entry.kind === 'pass') return this._formatPass(entry, time);
        if (entry.kind === 'hit') {
            return this._t('settingsPanel.labelsAndControls.gameHistoryHitLine', {
                time: time,
                n: String(entry.n || ''),
                size: entry.diameter == null ? this._none() : String(entry.diameter),
                motion: entry.moving
                    ? this._t('settingsPanel.labelsAndControls.gameHistoryMoving')
                    : this._t('settingsPanel.labelsAndControls.gameHistoryStill'),
                gap: this._formatGap(entry.ms),
                pointer: this._pointerLabel(entry.pointer),
                x: this._pct(entry.x),
                y: this._pct(entry.y)
            });
        }
        if (entry.kind === 'miss') {
            return this._t('settingsPanel.labelsAndControls.gameHistoryMissLine', {
                time: time,
                pointer: this._pointerLabel(entry.pointer),
                x: this._pct(entry.x),
                y: this._pct(entry.y)
            });
        }
        if (entry.kind === 'step') {
            return this._t('settingsPanel.labelsAndControls.gameHistoryStepLine', {
                time: time,
                dir: this._dirLabel(entry.dir),
                input: entry.input === 'pad'
                    ? this._t('settingsPanel.labelsAndControls.gameHistoryOnScreen')
                    : this._t('settingsPanel.labelsAndControls.gameHistoryPointerKey')
            });
        }
        if (entry.kind === 'goal') {
            var dirs = entry.directions || {};
            return this._t('settingsPanel.labelsAndControls.gameHistoryGoalLine', {
                time: time,
                n: String(entry.n || ''),
                presses: this._plural(entry.steps || 0, 'gameHistoryPressOne', 'gameHistoryPresses'),
                gap: this._formatGap(entry.ms),
                left: String(dirs.left || 0),
                right: String(dirs.right || 0),
                up: String(dirs.up || 0),
                down: String(dirs.down || 0)
            });
        }
        return '';
    },

    _emptySession() {
        return {
            game: 'pop',
            startedAt: 0,
            endedAt: 0,
            totals: this._freshTotals()
        };
    },

    _freshTotals() {
        return {
            hits: 0,
            misses: 0,
            goals: 0,
            steps: 0,
            keySteps: 0,
            padSteps: 0,
            movingHits: 0,
            firstHitMs: null,
            directions: { left: 0, right: 0, up: 0, down: 0 },
            hitGaps: [],
            goalGaps: [],
            goalSteps: []
        };
    },

    _ensureTotals(session) {
        if (!session.totals) session.totals = this._freshTotals();
        if (!session.totals.directions) {
            session.totals.directions = { left: 0, right: 0, up: 0, down: 0 };
        }
        if (!session.totals.hitGaps) session.totals.hitGaps = [];
        if (!session.totals.goalGaps) session.totals.goalGaps = [];
        if (!session.totals.goalSteps) session.totals.goalSteps = [];
        return session.totals;
    },

    /** Totals for Letters and Colors. */
    _roundTotals(session) {
        var totals = this._ensureTotals(session);
        if (!totals.round) {
            totals.round = {
                rounds: 0,
                firstTry: 0,
                wrong: 0,
                skipped: 0,
                gaps: [],
                items: {},
                sides: { left: { rounds: 0, firstTry: 0 }, right: { rounds: 0, firstTry: 0 } }
            };
        }
        return totals.round;
    },

    /** Totals for Catch. */
    _passTotals(session) {
        var totals = this._ensureTotals(session);
        if (!totals.pass) {
            totals.pass = {
                caught: 0,
                off: 0,
                none: 0,
                early: 0,
                late: 0,
                dirs: { left: { passes: 0, caught: 0 }, right: { passes: 0, caught: 0 } }
            };
        }
        return totals.pass;
    },

    _duration(session) {
        var ended = session.endedAt != null ? session.endedAt : this._now();
        return Math.max(0, ended - session.startedAt - (session.pausedMs || 0));
    },

    _percent(part, whole) {
        return whole === 0 ? null : Math.round((100 * part) / whole);
    },

    _roundSummary(session) {
        var totals = this._roundTotals(session);
        var practice = Object.keys(totals.items).map(function (item) {
            return {
                item: item,
                rounds: totals.items[item].rounds,
                firstTry: totals.items[item].firstTry
            };
        }).filter(function (entry) {
            return entry.firstTry < entry.rounds;
        }).sort(function (a, b) {
            return (b.rounds - b.firstTry) - (a.rounds - a.firstTry);
        });
        return {
            game: session.game,
            rounds: totals.rounds,
            firstTry: totals.firstTry,
            firstTryPercent: this._percent(totals.firstTry, totals.rounds),
            wrong: totals.wrong,
            skipped: totals.skipped,
            sides: totals.sides,
            practice: practice,
            durationMs: this._duration(session),
            medianRoundMs: this.median(totals.gaps)
        };
    },

    _passSummary(session) {
        var totals = this._passTotals(session);
        var passes = totals.caught + totals.off + totals.none;
        return {
            game: session.game,
            passes: passes,
            caught: totals.caught,
            caughtPercent: this._percent(totals.caught, passes),
            off: totals.off,
            none: totals.none,
            early: totals.early,
            late: totals.late,
            dirs: totals.dirs,
            durationMs: this._duration(session)
        };
    },

    _summaryFromTotals(session) {
        if (this._usesRounds(session.game)) return this._roundSummary(session);
        if (session.game === 'catch') return this._passSummary(session);
        var totals = this._ensureTotals(session);
        var attempts = totals.hits + totals.misses;
        var dirs = totals.directions;
        return {
            game: session.game,
            hits: totals.hits,
            misses: totals.misses,
            goals: totals.goals,
            steps: totals.steps,
            keySteps: totals.keySteps || 0,
            padSteps: totals.padSteps || 0,
            movingHits: totals.movingHits || 0,
            directions: {
                left: dirs.left || 0,
                right: dirs.right || 0,
                up: dirs.up || 0,
                down: dirs.down || 0
            },
            attempts: attempts,
            hitPercent: this._percent(totals.hits, attempts),
            durationMs: this._duration(session),
            firstHitMs: totals.firstHitMs,
            medianHitMs: this.median(totals.hitGaps),
            medianGoalMs: this.median(totals.goalGaps),
            medianSteps: this.median(totals.goalSteps)
        };
    },

    _totalsFromEvents(session) {
        var totals = this._freshTotals();
        var events = session.events || [];
        var lastHit = null;
        for (var i = 0; i < events.length; i++) {
            var entry = events[i];
            if (!entry) continue;
            if (entry.kind === 'hit') {
                totals.hits += 1;
                if (entry.moving) totals.movingHits += 1;
                if (typeof entry.ms === 'number') {
                    if (totals.firstHitMs == null) totals.firstHitMs = entry.ms;
                    this._pushSample(totals.hitGaps, entry.ms);
                }
                lastHit = entry.at;
            } else if (entry.kind === 'miss') {
                totals.misses += 1;
            } else if (entry.kind === 'step') {
                totals.steps += 1;
                if (entry.input === 'pad') totals.padSteps += 1;
                else totals.keySteps += 1;
                if (totals.directions[entry.dir] != null) totals.directions[entry.dir] += 1;
            } else if (entry.kind === 'goal') {
                totals.goals += 1;
                if (typeof entry.ms === 'number') this._pushSample(totals.goalGaps, entry.ms);
                if (typeof entry.steps === 'number') this._pushSample(totals.goalSteps, entry.steps);
            }
        }
        if (session.lastSuccessAt == null && lastHit != null) session.lastSuccessAt = lastHit;
        return totals;
    },

    _push(event) {
        var session = this.activeSession;
        if (!session) return;
        session.events.push(event);
        session.lastInputAt = event.at;
        if (session.events.length > this.MAX_EVENTS) {
            session.events.shift();
            session.trimmed = true;
        }
        this._save();
    },

    _pushSample(list, value) {
        list.push(value);
        if (list.length > this.MAX_EVENTS) list.shift();
    },

    _now() {
        return Date.now();
    },

    _ratio(value) {
        if (typeof value !== 'number' || !isFinite(value)) return null;
        var rounded = Math.round(value * 100) / 100;
        if (rounded < 0) return 0;
        if (rounded > 1) return 1;
        return rounded;
    },

    _diameter(value) {
        if (typeof value !== 'number' || !isFinite(value) || value <= 0) return null;
        return Math.round(value);
    },

    _pointer(value) {
        if (value === 'mouse' || value === 'touch' || value === 'pen' || value === 'key') return value;
        return 'unknown';
    },

    _pointerLabel(value) {
        if (value === 'mouse') return this._t('settingsPanel.labelsAndControls.gameHistoryPointerMouse');
        if (value === 'touch') return this._t('settingsPanel.labelsAndControls.gameHistoryPointerTouch');
        if (value === 'pen') return this._t('settingsPanel.labelsAndControls.gameHistoryPointerPen');
        if (value === 'key') return this._t('settingsPanel.labelsAndControls.gameHistoryPointerKey');
        return this._none();
    },

    _dirLabel(dir) {
        if (dir === 'left' || dir === 'right' || dir === 'up' || dir === 'down') {
            return this._t('games.pad.' + dir);
        }
        return dir || this._none();
    },

    _gameName(game) {
        var keys = {
            pop: 'games.menuPop',
            arrows: 'games.menuArrows',
            letters: 'games.menuLetters',
            colors: 'games.menuColors',
            'catch': 'games.menuCatch'
        };
        return keys[game] ? this._t(keys[game]) : (game || '');
    },

    _pct(ratio) {
        if (typeof ratio !== 'number' || !isFinite(ratio)) return this._none();
        return String(Math.round(ratio * 100));
    },

    _formatPercent(value) {
        if (value == null || !isFinite(value)) return this._none();
        return this._t('settingsPanel.labelsAndControls.gameHistoryPercent', { n: String(value) });
    },

    _plural(count, oneKey, manyKey) {
        var n = typeof count === 'number' && isFinite(count) ? count : 0;
        var key = n === 1 ? oneKey : manyKey;
        return this._t('settingsPanel.labelsAndControls.' + key, { n: String(n) });
    },

    _pluralCount(value, oneKey, manyKey) {
        if (value == null || !isFinite(value)) return this._none();
        var key = value === 1 ? oneKey : manyKey;
        return this._t('settingsPanel.labelsAndControls.' + key, { n: this._formatCount(value) });
    },

    _formatCount(value) {
        if (value == null || !isFinite(value)) return this._none();
        if (Math.round(value) === value) return String(value);
        return (Math.round(value * 10) / 10).toFixed(1);
    },

    _formatGap(ms) {
        if (ms == null || typeof ms !== 'number' || !isFinite(ms)) return this._none();
        if (ms < 0) ms = 0;
        if (ms < 10000) {
            var tenths = Math.round(ms / 100) / 10;
            return this._t('settingsPanel.labelsAndControls.gameHistorySeconds', { n: tenths.toFixed(1) });
        }
        var sec = Math.round(ms / 1000);
        if (sec < 60) {
            return this._t('settingsPanel.labelsAndControls.gameHistorySeconds', { n: String(sec) });
        }
        var minutes = Math.floor(sec / 60);
        var seconds = sec % 60;
        var secondText = (seconds < 10 ? '0' : '') + seconds;
        return this._t('settingsPanel.labelsAndControls.gameHistoryMinutes', {
            m: String(minutes),
            s: secondText
        });
    },

    _none() {
        return this._t('settingsPanel.labelsAndControls.gameHistoryNone');
    },

    _t(path, vars) {
        if (typeof CVII18n !== 'undefined' && CVII18n.t) return CVII18n.t(path, vars);
        return path;
    },

    _formatTime(ms) {
        return new Date(ms).toLocaleTimeString();
    },

    _formatDate(ms) {
        return new Date(ms).toLocaleString();
    },

    _notify() {
        if (typeof CVISettings !== 'undefined' && CVISettings.refreshGameHistoryIfOpen) {
            CVISettings.refreshGameHistoryIfOpen();
        }
    },

    _load() {
        var saved = null;
        try {
            saved = localStorage.getItem(this.STORAGE_KEY);
        } catch (e) {
            saved = null;
        }
        if (!saved) {
            this.sessions = [];
            this.activeSession = null;
            return;
        }
        try {
            var data = JSON.parse(saved);
            this.sessions = Array.isArray(data.sessions) ? data.sessions : [];
        } catch (e) {
            this.sessions = [];
        }
        this.activeSession = null;
    },

    /**
     * Another tab saved or cleared the history. Take its list and keep this tab's own
     * play in it, so the next save here does not erase the other tab's plays.
     */
    _onStorage(event) {
        if (event.key !== this.STORAGE_KEY && event.key !== null) return;
        var own = this.activeSession;
        this._load();
        this.activeSession = own;
        if (own) {
            this.sessions = this.sessions.filter(function (s) { return s && s.id !== own.id; });
            this.sessions.push(own);
            this.sessions.sort(function (a, b) { return b.startedAt - a.startedAt; });
        }
        this._notify();
    },

    _save() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
                version: this.VERSION,
                sessions: this.sessions
            }));
        } catch (e) {
            console.error('Failed to save game history:', e);
        }
    },

    _pruneSessions() {
        if (this.sessions.length <= this.MAX_SESSIONS) return;
        this.sessions = this.sessions.slice(0, this.MAX_SESSIONS);
    },

    _finalizeOrphanedSessions() {
        var self = this;
        var count = this.sessions.length;
        this.sessions = this.sessions.filter(function (session) {
            return session && (session.endedAt != null || !self._untouched(session));
        });
        var changed = this.sessions.length !== count;
        for (var i = 0; i < this.sessions.length; i++) {
            var session = this.sessions[i];
            if (session.endedAt != null) continue;
            var events = session.events || [];
            var last = events.length > 0 ? events[events.length - 1].at : session.startedAt;
            if (session.lastInputAt > last) last = session.lastInputAt;
            session.endedAt = last || session.startedAt;
            changed = true;
        }
        this.activeSession = null;
        if (changed) this._save();
    }
};
