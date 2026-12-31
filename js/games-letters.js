/**
 * CVI Type Talker - Letters game
 * One very large letter. The student finds that key. A wrong key gets the same finger
 * hint as Teacher Mode, and the letter stays until it is found or passed over.
 */
var CVILettersGame = {
    /** Letters that have their own key on a standard keyboard for each language. */
    ALPHABETS: {
        en: 'abcdefghijklmnopqrstuvwxyz',
        es: 'abcdefghijklmnñopqrstuvwxyz',
        fr: 'abcdefghijklmnopqrstuvwxyz',
        ar: 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'
    },

    letter: '',
    found: 0,
    _bag: [],
    _timer: 0,

    init: function () {
        var self = this;
        var skip = document.getElementById('games-letters-skip');
        if (skip) {
            skip.addEventListener('click', function () {
                self.skip();
            });
        }
    },

    alphabet: function () {
        var code = typeof CVII18n !== 'undefined' ? CVII18n.current : 'en';
        return (this.ALPHABETS[code] || this.ALPHABETS.en).split('');
    },

    start: function () {
        this.stop();
        this.found = 0;
        this.letter = '';
        this._bag = [];
        this.render();
        this._nextSoon();
    },

    stop: function () {
        clearTimeout(this._timer);
        this._timer = 0;
    },

    /** The game's name or "yes" is spoken first, then the next letter appears. */
    _nextSoon: function () {
        var self = this;
        this._timer = setTimeout(function () {
            self._timer = 0;
            self._next();
        }, CVIGames.NEXT_MS);
    },

    _next: function () {
        if (this._bag.length === 0) this._bag = CVIGames.shuffled(this.alphabet(), this.letter);
        this.letter = this._bag.shift();
        var history = CVIGames._history();
        if (history) history.startRound(this.show(this.letter));
        this.render();
        CVIGames._speakLetter(this.letter);
    },

    /** Capital letters match the keycaps. Arabic has no capitals. */
    show: function (letter) {
        return letter.toUpperCase();
    },

    isRight: function (key) {
        return key.toLowerCase() === this.letter;
    },

    press: function (key) {
        if (this._timer || !this.letter) return;
        var history = CVIGames._history();
        if (!this.isRight(key)) {
            if (history) history.recordWrong(this.show(key));
            CVIGames._speak(CVIKeyboard._teacherKeyPromptMessage(this.letter, true));
            return;
        }
        if (history) history.recordRight('key');
        this.found += 1;
        CVIGames._speak(CVIGames._t('games.yes'));
        this._nextSoon();
        this.render();
    },

    skip: function () {
        if (this._timer || !this.letter) return;
        var history = CVIGames._history();
        if (history) history.recordSkip();
        this._next();
        document.getElementById('games-letters').focus();
    },

    /** Space or Enter: press the Skip button when it has focus, or hear the letter again. */
    action: function (target) {
        if (target && target.id === 'games-letters-skip') this.skip();
        else if (!this._timer && this.letter) CVIGames._speakLetter(this.letter);
    },

    direction: function () {},

    render: function () {
        var box = document.getElementById('games-letter');
        if (!box) return;
        box.textContent = this.letter ? this.show(this.letter) : '';
        box.classList.toggle('is-right', !!this._timer && !!this.letter);
        this._applyLook(box);
        CVIGames._setText('games-letters-status', CVIGames._t('games.lettersCount', { count: this.found }));
    },

    /** Font, colors, and outline from Text Appearance, scaled up to the size of this letter. */
    _applyLook: function (box) {
        var look = CVIGames.typingAppearance(typeof CVISettings !== 'undefined' ? CVISettings.current : null);
        var color = look.color;
        // Without an outline, a font color too close to the background would not be seen.
        if (!look.bubble && CVIColors.contrastRatio(color, look.backgroundColor) < 3) {
            color = CVIColors.readableText(look.backgroundColor);
        }
        box.style.fontFamily = look.fontFamily;
        box.style.color = color;
        box.style.backgroundColor = look.backgroundColor;
        box.style.webkitTextStroke = look.bubble
            ? (2 * look.bubbleSizePx / look.fontSizePx).toFixed(3) + 'em ' + look.bubbleColor
            : '0';
    }
};
