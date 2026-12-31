/**
 * CVI Type Talker - Catch game
 * A bright circle crosses slowly toward a ring. The student presses Space, or clicks
 * anywhere, while the circle is in the ring. One button is enough, so a switch that sends
 * Space or Enter works. The circle comes from each side equally often.
 */
var CVICatchGame = {
    /** The circle counts as in the ring when their centers are this close, in pixels. */
    REACH_PX: 80,
    START_X: 0.06,
    /** Field widths per second. */
    SPEED: 0.1,
    MIN_SPEED: 0.04,
    MAX_SPEED: 0.22,
    /** Stop after this many trips without a press, so an empty chair is not recorded. */
    IDLE_LIMIT: 3,

    x: 0.06,
    dir: 'right',
    speed: 0.1,
    caught: 0,
    early: 0,
    late: 0,
    waiting: false,
    _idle: 0,
    _dirs: [],
    _timer: 0,
    _missAt: 0,
    _lastInput: 'key',

    init: function () {
        var self = this;
        var field = document.getElementById('games-catch-field');
        if (field) {
            field.addEventListener('pointerdown', function (event) {
                if (event.button !== 0) return;
                self.press(CVIGames._popPointer(event));
            });
        }
    },

    start: function () {
        this.stop();
        this.caught = 0;
        this.speed = this.SPEED;
        this.waiting = false;
        this._idle = 0;
        this._dirs = [];
        this._nextPass();
        this.render();
    },

    stop: function () {
        clearTimeout(this._timer);
        this._timer = 0;
    },

    _nextPass: function () {
        if (this._dirs.length === 0) this._dirs = CVIGames.shuffled(['right', 'right', 'left', 'left']);
        this.dir = this._dirs.shift();
        this.x = this.dir === 'right' ? this.START_X : 1 - this.START_X;
        this.early = 0;
        this.late = 0;
        this._missAt = 0;
        this._place();
    },

    /** 'in' while the circle is in the ring, 'early' before it, 'late' after it. */
    zone: function (x, dir, width) {
        var past = (dir === 'right' ? x - 0.5 : 0.5 - x) * width;
        if (Math.abs(past) <= this.REACH_PX) return 'in';
        return past < 0 ? 'early' : 'late';
    },

    /** With reduced motion the circle moves in eight still steps instead of sliding. */
    shownX: function (x, stepped) {
        return stepped ? 0.5 + Math.round((x - 0.5) * 8) / 8 : x;
    },

    _currentZone: function () {
        var field = document.getElementById('games-catch-field');
        var x = this.shownX(this.x, CVIGames._reducedMotion());
        return this.zone(x, this.dir, field ? field.clientWidth : 0);
    },

    tick: function (dt) {
        if (this._timer || this.waiting) return;
        this.x += (this.dir === 'right' ? 1 : -1) * this.speed * dt;
        if (this.x < this.START_X || this.x > 1 - this.START_X) this._missed();
        else this._place();
    },

    press: function (input) {
        if (this._timer) return;
        if (this.waiting) {
            this.waiting = false;
            this._idle = 0;
            this._nextPass();
            this.render();
            return;
        }
        var zone = this._currentZone();
        if (zone === 'in') {
            this._record('caught', input);
            this._idle = 0;
            this.caught += 1;
            CVIGames._speak(CVIGames._t('games.yes'));
            this._holdThenNext();
            return;
        }
        // The second half of a double press is not another try.
        if (Date.now() - this._missAt < CVIGames.SETTLE_MS) return;
        this._missAt = Date.now();
        this[zone] += 1;
        this._lastInput = input;
        CVIGames._speak(CVIGames._t(zone === 'early' ? 'games.catchEarly' : 'games.catchLate'));
    },

    /** Leave the circle in the ring for a moment, then send the next one. */
    _holdThenNext: function () {
        var self = this;
        this.x = 0.5;
        this._timer = setTimeout(function () {
            self._timer = 0;
            self._nextPass();
        }, CVIGames.NEXT_MS);
        this.render();
    },

    /** The circle reached the far side. */
    _missed: function () {
        var pressed = this.early + this.late > 0;
        this._record(pressed ? 'off' : 'none', this._lastInput);
        this._idle = pressed ? 0 : this._idle + 1;
        if (this._idle >= this.IDLE_LIMIT) {
            this.waiting = true;
            CVIGames._speak(CVIGames._t('games.catchPaused'));
        }
        this._nextPass();
        this.render();
    },

    _record: function (result, input) {
        var history = CVIGames._history();
        if (!history) return;
        history.recordPass({
            result: result,
            dir: this.dir,
            early: this.early,
            late: this.late,
            pointer: input
        });
    },

    action: function () {
        this.press('key');
    },

    direction: function (dir) {
        if (dir !== 'up' && dir !== 'down') return;
        var next = this.speed * (dir === 'up' ? 1.25 : 0.8);
        next = Math.min(this.MAX_SPEED, Math.max(this.MIN_SPEED, next));
        if (next === this.speed) return;
        this.speed = next;
        CVIGames._speak(CVIGames._t(dir === 'up' ? 'games.faster' : 'games.slower'));
    },

    _place: function () {
        var ball = document.getElementById('games-catch-ball');
        var ring = document.getElementById('games-catch-ring');
        if (!ball || !ring) return;
        ball.style.left = (this.shownX(this.x, CVIGames._reducedMotion()) * 100) + '%';
        ring.classList.toggle('is-ready', !this.waiting && this._currentZone() === 'in');
    },

    render: function () {
        this._place();
        CVIGames._setText('games-catch-status', this.waiting
            ? CVIGames._t('games.catchPaused')
            : CVIGames._t('games.catchCount', { count: this.caught }));
    }
};
