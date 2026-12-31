/**
 * CVI Type Talker - Colors game
 * Two bright circles, one on each side. The student is asked for one color and picks it
 * with a click, a touch, or the left and right arrow keys. The right answer is on each
 * side equally often, so Game History can compare the student's left and right sides.
 */
var CVIColorsGame = {
    COLORS: {
        red: '#FF2D2D',
        yellow: '#FFE600',
        blue: '#2F7BFF',
        green: '#00D000'
    },

    /** Red and green are never shown together: some students cannot tell them apart. */
    PARTNERS: {
        red: ['yellow', 'blue'],
        yellow: ['red', 'blue', 'green'],
        blue: ['red', 'yellow', 'green'],
        green: ['yellow', 'blue']
    },

    target: '',
    other: '',
    side: 'left',
    found: 0,
    _bag: [],
    _sides: [],
    _timer: 0,
    _wrongAt: 0,

    init: function () {
        var self = this;
        ['left', 'right'].forEach(function (side) {
            var button = document.getElementById('games-color-' + side);
            if (!button) return;
            button.addEventListener('pointerdown', function (event) {
                if (event.button !== 0) return;
                event.preventDefault();
                self.choose(side, CVIGames._popPointer(event));
            });
            // Screen readers and switch software press the button without a pointer.
            button.addEventListener('click', function (event) {
                if (event.detail === 0) self.choose(side, 'unknown');
            });
        });
    },

    start: function () {
        this.stop();
        this.target = '';
        this.found = 0;
        this._bag = [];
        this._sides = [];
        this._wrongAt = 0;
        this.render();
        this._nextSoon();
    },

    stop: function () {
        clearTimeout(this._timer);
        this._timer = 0;
    },

    _nextSoon: function () {
        var self = this;
        this._timer = setTimeout(function () {
            self._timer = 0;
            self._next();
        }, CVIGames.NEXT_MS);
    },

    _next: function () {
        if (this._bag.length === 0) this._bag = CVIGames.shuffled(Object.keys(this.COLORS), this.target);
        if (this._sides.length === 0) this._sides = CVIGames.shuffled(['left', 'left', 'right', 'right']);
        this.target = this._bag.shift();
        this.side = this._sides.shift();
        var partners = this.PARTNERS[this.target];
        this.other = partners[Math.floor(Math.random() * partners.length)];
        this._wrongAt = 0;
        var history = CVIGames._history();
        if (history) history.startRound(this.target, this.side);
        this.render();
        CVIGames._speak(this._ask());
    },

    _name: function (color) {
        return CVIGames._t('games.colorNames.' + color);
    },

    _ask: function () {
        return CVIGames._t('games.colorsFind', { color: this._name(this.target) });
    },

    choose: function (side, input) {
        if (this._timer || !this.target) return;
        // The second half of a double-click on the wrong circle is not another choice.
        if (Date.now() - this._wrongAt < CVIGames.SETTLE_MS) return;
        var history = CVIGames._history();
        if (side !== this.side) {
            this._wrongAt = Date.now();
            if (history) history.recordWrong(this.other);
            CVIGames._speak(CVIGames._t('games.colorsThatIs', { color: this._name(this.other) }) +
                ' ' + this._ask());
            return;
        }
        if (history) history.recordRight(input);
        this.found += 1;
        CVIGames._speak(CVIGames._t('games.yes'));
        this._nextSoon();
        this.render();
    },

    /** Space or Enter: pick the circle that has focus, or hear the color again. */
    action: function (target) {
        if (target && target.id === 'games-color-left') this.choose('left', 'key');
        else if (target && target.id === 'games-color-right') this.choose('right', 'key');
        else if (!this._timer && this.target) CVIGames._speak(this._ask());
    },

    direction: function (dir) {
        if (dir === 'left' || dir === 'right') this.choose(dir, 'key');
    },

    render: function () {
        var self = this;
        var done = !!this._timer;
        ['left', 'right'].forEach(function (side) {
            var button = document.getElementById('games-color-' + side);
            if (!button) return;
            var isTarget = side === self.side;
            var color = isTarget ? self.target : self.other;
            // After a right answer only that circle stays, so there is one thing to look at.
            button.hidden = !self.target || (done && !isTarget);
            button.classList.toggle('is-right', done && isTarget);
            if (!self.target) return;
            button.style.backgroundColor = self.COLORS[color];
            button.setAttribute('aria-label', self._name(color));
        });
        CVIGames._setText('games-colors-prompt', this.target ? this._ask() : '');
        CVIGames._setText('games-colors-status', CVIGames._t('games.colorsCount', { count: this.found }));
    }
};
