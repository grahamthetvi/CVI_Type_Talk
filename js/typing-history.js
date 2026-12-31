/**
 * CVI Type Talker - Typing History Module
 * Persists multi-session word history with WPM/LPM in localStorage.
 */
const CVITypingHistory = {
    STORAGE_KEY: 'cvi-typing-sessions',
    VERSION: 1,
    MAX_SESSIONS: 50,

    sessions: [],
    activeSession: null,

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

    /**
     * Begin a new typing session (called when typing starts). It joins the saved list
     * with its first word, so opening the app and leaving does not push out real sessions.
     */
    startSession() {
        if (this.activeSession) return;

        var studentName = '';
        if (typeof CVISettings !== 'undefined' && CVISettings.getSettings) {
            studentName = CVISettings.getSettings().studentName || '';
        }

        this.activeSession = {
            id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
            startedAt: Date.now(),
            endedAt: null,
            studentName: studentName,
            words: [],
            summary: null
        };
    },

    /** Put the active session at the top of the saved list, once. */
    _keepActiveSession() {
        if (this.sessions.indexOf(this.activeSession) !== -1) return;
        this.sessions.unshift(this.activeSession);
        this._pruneSessions();
    },

    /**
     * The student name was saved in Settings. A session that has no name yet takes it.
     * A different name is a different student, so that student gets a new session.
     */
    applyStudentName(name) {
        var session = this.activeSession;
        var next = String(name || '').trim();
        if (!session || next === String(session.studentName || '').trim()) return;
        var keyboard = typeof CVIKeyboard !== 'undefined' ? CVIKeyboard : null;
        var typed = session.words.length > 0 || !!(keyboard && keyboard.letterCount > 0);
        if (typed && session.studentName && keyboard) {
            keyboard.restartSession();
            return;
        }
        session.studentName = next;
        if (session.words.length > 0) this._save();
    },

    /**
     * Record a word typed in a game. It has no WPM or LPM, because steering and playing
     * are not typing time.
     */
    recordGameWord(word, game) {
        if (!word || !word.trim()) return;
        if (!this.activeSession) this.startSession();
        this._addWord({ word: word.trim(), at: Date.now(), game: game });
    },

    /**
     * Record a completed word in the active session.
     */
    recordWord(word, metrics) {
        if (!this.activeSession || !word || !word.trim()) return;

        this._addWord({
            word: word.trim(),
            at: Date.now(),
            wpm: metrics && metrics.wpm != null ? metrics.wpm : 0,
            lpm: metrics && metrics.lpm != null ? metrics.lpm : 0
        });
    },

    _addWord(entry) {
        this.activeSession.words.push(entry);
        this._keepActiveSession();
        this._save();
        if (typeof CVISettings !== 'undefined' && CVISettings.refreshWordHistoryIfOpen) {
            CVISettings.refreshWordHistoryIfOpen();
        }
    },

    /**
     * Finalize the active session with summary metrics.
     */
    endSession(metrics) {
        if (!this.activeSession) return;

        var session = this.activeSession;
        // Letters without a finished word still count as a session worth reviewing
        if (session.words.length === 0 && !(metrics && metrics.letterCount > 0)) {
            this.activeSession = null;
            return;
        }
        this._keepActiveSession();
        session.endedAt = Date.now();
        session.summary = {
            wordCount: session.words.length,
            letterCount: metrics && metrics.letterCount != null ? metrics.letterCount : 0,
            durationMs: session.endedAt - session.startedAt,
            finalWpm: metrics && metrics.wpm != null ? metrics.wpm : 0,
            finalLpm: metrics && metrics.lpm != null ? metrics.lpm : 0
        };

        this.activeSession = null;
        this._save();
    },

    /**
     * Words from the current (in-progress) session for display.
     */
    getActiveWords() {
        if (!this.activeSession) return [];
        return this.activeSession.words.slice();
    },

    /**
     * Completed sessions (newest first), excluding the active session.
     */
    getPastSessions() {
        return this.sessions.filter(function (s) {
            return s.endedAt != null;
        });
    },

    /**
     * Clear all stored session history.
     */
    clearAll() {
        this.sessions = [];
        this.activeSession = null;
        localStorage.removeItem(this.STORAGE_KEY);
        if (typeof CVISettings !== 'undefined' && CVISettings.refreshWordHistoryIfOpen) {
            CVISettings.refreshWordHistoryIfOpen();
        }
    },

    _load() {
        var saved = localStorage.getItem(this.STORAGE_KEY);
        if (!saved) {
            this.sessions = [];
            return;
        }
        try {
            var data = JSON.parse(saved);
            this.sessions = Array.isArray(data.sessions) ? data.sessions : [];
            this.activeSession = this.sessions.find(function (s) {
                return s.endedAt == null;
            }) || null;
        } catch (e) {
            this.sessions = [];
            this.activeSession = null;
        }
    },

    /**
     * Another tab saved or cleared the history. Take its list and keep this tab's own
     * session in it, so the next save here does not erase the other tab's words.
     */
    _onStorage(event) {
        if (event.key !== this.STORAGE_KEY && event.key !== null) return;
        var own = this.activeSession;
        var saved = own && this.sessions.indexOf(own) !== -1;
        this._load();
        this.activeSession = own;
        if (own && saved) {
            if (this.sessions.length === 0) own.words = [];
            this.sessions = this.sessions.filter(function (s) { return s.id !== own.id; });
            if (own.words.length > 0) {
                this.sessions.push(own);
                this.sessions.sort(function (a, b) { return b.startedAt - a.startedAt; });
            }
        }
        if (typeof CVISettings !== 'undefined' && CVISettings.refreshWordHistoryIfOpen) {
            CVISettings.refreshWordHistoryIfOpen();
        }
    },

    _save() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
                version: this.VERSION,
                sessions: this.sessions
            }));
        } catch (e) {
            console.error('Failed to save typing history:', e);
        }
    },

    _pruneSessions() {
        if (this.sessions.length <= this.MAX_SESSIONS) return;
        this.sessions = this.sessions.slice(0, this.MAX_SESSIONS);
    },

    _finalizeOrphanedSessions() {
        var orphaned = this.sessions.filter(function (s) {
            return s.endedAt == null;
        });
        for (var i = 0; i < orphaned.length; i++) {
            var session = orphaned[i];
            session.endedAt = session.words.length > 0
                ? session.words[session.words.length - 1].at
                : session.startedAt;
            var typed = session.words.filter(function (w) { return w.wpm != null; });
            var lastWord = typed.length > 0 ? typed[typed.length - 1] : null;
            session.summary = {
                wordCount: session.words.length,
                letterCount: typed.reduce(function (sum, w) { return sum + w.word.length; }, 0),
                durationMs: session.endedAt - session.startedAt,
                finalWpm: lastWord ? lastWord.wpm : 0,
                finalLpm: lastWord ? lastWord.lpm : 0
            };
        }
        this.activeSession = null;
        if (orphaned.length > 0) {
            this._save();
        }
    },

    _formatTime(ms) {
        return new Date(ms).toLocaleTimeString();
    },

    _formatDate(ms) {
        return new Date(ms).toLocaleString();
    },

    formatWordLine(entry) {
        if (entry.game && typeof CVII18n !== 'undefined' && CVII18n.t) {
            return CVII18n.t('settingsPanel.labelsAndControls.historyGameWordLine', {
                time: this._formatTime(entry.at),
                word: entry.word,
                game: CVII18n.t('games.menuDrive')
            });
        }
        if (typeof CVII18n !== 'undefined' && CVII18n.t) {
            return CVII18n.t('settingsPanel.labelsAndControls.historyWordLine', {
                time: this._formatTime(entry.at),
                word: entry.word,
                wpm: String(entry.wpm),
                lpm: String(entry.lpm)
            });
        }
        return this._formatTime(entry.at) + '  —  ' + entry.word +
            '  (WPM: ' + entry.wpm + ', LPM: ' + entry.lpm + ')';
    },

    formatSessionLabel(session) {
        var summary = session.summary || {};
        var name = session.studentName ? ' — ' + session.studentName : '';
        if (typeof CVII18n !== 'undefined' && CVII18n.t) {
            return CVII18n.t('settingsPanel.labelsAndControls.pastSessionOption', {
                date: this._formatDate(session.startedAt),
                words: String(summary.wordCount || session.words.length),
                wpm: String(summary.finalWpm || 0),
                lpm: String(summary.finalLpm || 0),
                name: name
            });
        }
        return this._formatDate(session.startedAt) + ' — ' +
            (summary.wordCount || session.words.length) + ' words — WPM: ' +
            (summary.finalWpm || 0) + ', LPM: ' + (summary.finalLpm || 0) + name;
    }
};
