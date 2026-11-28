const fs = require('fs');
const path = require('path');

const supportedLanguages = [
    { name: '简体中文', value: 'zh' },
    { name: 'English', value: 'en_CA' },
];

function normalizeLanguage(value, fallback) {
    const code = typeof value === 'string' ? value.toLowerCase().replace('_', '-') : '';
    if (code === 'zh' || code === 'zh-cn') return 'zh';
    if (code === 'en' || code === 'en-ca' || code === 'en-us' || code === 'en-gb') return 'en_CA';
    return fallback;
}

module.exports = function(s, config) {
    config.language = normalizeLanguage(config.language, 'zh');
    s.languageModifications = {};
    s.listOfPossibleLanguages = supportedLanguages.map((entry) => ({ ...entry }));
    s.loadedLanguages = {};

    function readLanguage(code) {
        return JSON.parse(fs.readFileSync(path.join(s.location.languages, code + '.json'), 'utf8'));
    }

    function getLanguage(code) {
        if (!s.loadedLanguages[code]) {
            const english = readLanguage('en_CA');
            const translation = code === 'en_CA' ? english : { ...english, ...readLanguage(code) };
            s.loadedLanguages[code] = Object.assign(translation, ...(s.languageModifications[code] || []));
        }
        return s.loadedLanguages[code];
    }

    s.copySystemDefaultLanguage = () => ({ ...getLanguage(config.language) });
    s.getLanguageFile = (rule) => getLanguage(normalizeLanguage(rule, config.language));
    s.reloadLanguages = () => {
        s.loadedLanguages = {};
        getLanguage(config.language);
    };
    return s.copySystemDefaultLanguage();
};
