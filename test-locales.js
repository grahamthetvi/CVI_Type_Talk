const fs = require('fs');
const path = require('path');

const LOCALES = ['en', 'ar', 'es', 'fr'];

function shape(value) {
    if (Array.isArray(value)) {
        return 'array';
    }
    if (value && typeof value === 'object') {
        var out = {};
        Object.keys(value).sort().forEach(function (key) {
            out[key] = shape(value[key]);
        });
        return out;
    }
    return typeof value;
}

function loadLocale(code) {
    var file = path.join('locales', code + '.json');
    var raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw);
}

console.log('Running locale key-tree tests...');
var trees = {};
var failed = false;

LOCALES.forEach(function (code) {
    try {
        trees[code] = shape(loadLocale(code));
        console.log('✅ PASS | locales/' + code + '.json parsed');
    } catch (err) {
        failed = true;
        console.log('❌ FAIL | locales/' + code + '.json — ' + err.message);
    }
});

if (!failed) {
    var expected = JSON.stringify(trees.en);
    LOCALES.slice(1).forEach(function (code) {
        var actual = JSON.stringify(trees[code]);
        var passed = actual === expected;
        console.log((passed ? '✅ PASS' : '❌ FAIL') + ' | ' + code + ' key tree matches en');
        if (!passed) {
            failed = true;
        }
    });
}

function placeholders(value, prefix, out) {
    Object.keys(value).forEach(function (key) {
        var item = value[key];
        if (typeof item === 'string') out[prefix + key] = (item.match(/\{\w+\}/g) || []).sort().join(' ');
        else if (item && !Array.isArray(item)) placeholders(item, prefix + key + '.', out);
    });
    return out;
}

if (!failed) {
    var english = placeholders(loadLocale('en'), '', {});
    LOCALES.slice(1).forEach(function (code) {
        var other = placeholders(loadLocale(code), '', {});
        var wrong = Object.keys(english).filter(function (key) { return english[key] !== other[key]; });
        console.log((wrong.length ? '❌ FAIL' : '✅ PASS') + ' | ' + code + ' placeholders match en ' + wrong.join(', '));
        if (wrong.length) failed = true;
    });

    var html = fs.readFileSync('index.html', 'utf8');
    var used = (html.match(/data-i18n(?:-attr)?="[^"]+"/g) || []).map(function (attr) {
        return attr.replace(/^[^"]*"(?:[\w-]+:)?/, '').replace(/"$/, '').trim();
    });
    var missing = used.filter(function (key) { return english[key] === undefined; });
    console.log((missing.length ? '❌ FAIL' : '✅ PASS') + ' | index.html keys exist ' + missing.join(', '));
    if (missing.length) failed = true;
}

if (failed) {
    process.exit(1);
}
console.log('All locale key-tree tests passed.');
