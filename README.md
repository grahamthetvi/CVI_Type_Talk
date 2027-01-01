# CVI Type Talker

An accessible, browser-based typing app for learners with **Cortical Visual Impairment (CVI)**. Students type letters and words, hear them spoken with the **Web Speech API**, and see **real images** matched to completed words. Settings support high-contrast display, timing controls, optional background removal, profanity filtering, approved word lists, **color words** (a typed color name can turn that color, or the whole screen can), and **Teacher Mode** (guided spelling with audio prompts).

**Live site:** [https://cvitypetalk.com](https://cvitypetalk.com)

The interface, spoken prompts, and camera trigger words (for example *me* / *you*, *yo* / *tú*, *moi* / *toi*) are available in **English, Spanish, French, and Arabic**. A physical keyboard is required.

## Using the app

Open the live site (or run locally as below). The first screen explains keyboard shortcuts, Teacher Mode, and that a **physical keyboard** is required. A **Settings** guide in the app describes every customization option. **Teacher Mode** is a button in the top corner (or **Ctrl+Shift+Y**). No install or account is needed.

## Skill games

**Play** on the first screen or the toolbar (also **Ctrl+Shift+G**) opens six short games. They use the same high-contrast colors as the typer and do not load photos from the web.

| Game | What the student does | Input |
| --- | --- | --- |
| **Drive** | Types a vehicle word (car, truck, van, or SUV, plus the same idea in Spanish, French, and Arabic) and steers that vehicle on a simple road. | Typing, arrow keys, or a click |
| **Letters** | Finds the key for one very large letter. A wrong key gets the same finger hint as Teacher Mode. Every letter comes up once before any repeats. **Skip this letter** moves on. | Typing |
| **Pop** | Clicks one large circle. | Mouse or touch |
| **Colors** | Hears a color and picks it from two circles, one on each side. The right answer is on each side equally often. Red and green are never paired. | Mouse, touch, or the left and right arrow keys |
| **Arrows** | Moves a circle onto a red ring. | Arrow keys |
| **Catch** | Presses when a slow circle is in the ring. The up and down arrows change the speed. One button is enough, so a switch that sends Space or Enter works. After three trips with no press it waits. | Space, Enter, or a click anywhere |

Letters uses the font, colors, and outline from **Text Appearance** in Settings.

## What is recorded

Everything stays in this browser, with the student name from Settings. A teacher can review it in Settings.

**Typing** (Session Word History and Past Sessions) lists every finished word with the time, WPM, and LPM.

- WPM and LPM are averages for the session so far. The clock runs only while the typing area is active and stops at the latest key press. Games, Settings, an enlarged photo, a hidden tab, and an idle screen are left out.
- A word counts once, even with Space and then Enter. A Teacher Mode word that was left unfinished does not count. A held key counts as one letter.
- Words typed in Drive are listed with the game's name and no speed.
- Saving a different student name in Settings starts a new session for that student. A name saved for a session that has none is added to it.

**Game History** lists each play of the other five games: the totals first, then each event with its time.

- **Pop**: each hit and miss, the place, and mouse, touch, pen, or keyboard. The second half of a double-click (within 0.4 seconds of a hit) is ignored.
- **Arrows**: each press with its direction, and the presses and time for each goal.
- **Letters** and **Colors**: the time to the right answer, each wrong choice before it, the share that were right on the first try, and which letters or colors need more practice. Colors also compares the left and right sides.
- **Catch**: circles caught, presses that were too early or too late, and trips with no press, for each direction.

Time with the tab hidden is left out. A game that is opened and left within ten seconds without any input is not saved.

## Tech stack

- **Vanilla** HTML, CSS, and JavaScript (no build step or package manager).
- **GitHub Pages** deploys the repository as static files (see `.github/workflows/deploy.yml`).

## Running locally

Because the app loads ES modules (for example optional background removal from a CDN), serve the folder over HTTP instead of opening `index.html` as a `file://` URL.

Example:

```bash
npx --yes serve .
```

Then open the URL the tool prints (often `http://localhost:3000`).

## Tests

Profanity-filter logic, the local English word dictionary, locale parity, typing speed and history, skill games, and game-history recording are covered by small Node scripts:

```bash
node run-tests.js
```

The bundled English word list and multilingual profanity list can be regenerated with:

```bash
node scripts/build-word-lists.js
```

## Deployment

Pushes to the `main` branch trigger the **Deploy to GitHub Pages** workflow. The site hostname is configured via `CNAME` (`cvitypetalk.com`).

## External services and data

When images are shown for typed words, the browser may request:

- **[Wikimedia Commons API](https://commons.wikimedia.org/wiki/Commons:API)** — image search and metadata.

Word validation (English UI only) uses a **bundled offline English word list** (~47,000 common words from [FrequencyWords](https://github.com/hermitdave/FrequencyWords)) plus teacher-configured extras (preload list, allowed words, custom local images, student name). Spanish, French, and Arabic skip this check and send finished words to Wikimedia instead. No external dictionary API is called.

Profanity filtering uses a bundled list generated from [LDNOOBWV2](https://github.com/LDNOOBWV2/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words_V2) for English, Arabic, Spanish, and French. Teachers can add extra blocked words in Settings.

Optional **background removal** uses [@imgly/background-removal](https://github.com/imgly/background-removal-js) loaded from **jsDelivr**; the model downloads client-side on first use (on the order of tens of megabytes) and is cached by the browser.

Speech uses each visitor’s **local text-to-speech voices** (browser-dependent) matching the selected UI language when a voice is installed. Settings, one-time consent, typing sessions (`cvi-typing-sessions`), and game plays (`cvi-game-sessions`) are stored in **`localStorage`** on the user’s device only. Nothing from those records is uploaded.

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE).
