/** Standard profanity masking filter for English and Vietnamese lyrics (preserving first/last letters & timestamps). */

const PROFANITY_TERMS = [
    // Multi-word phrases first (longest match priority)
    'thằng chó đẻ', 'đồ chó đẻ', 'vãi lồn', 'vãi cặc', 'chó đẻ', 'mẹ mày', 'mẹ kiếp', 'khốn nạn', 'óc chó',
    'con đĩ', 'đồ chó', 'thằng chó', 'ngu lồn', 'bố láo',
    'dit me', 'du ma', 'du me', 'con cac', 'cai lon', 'lon me',
    'cho de', 'me may', 'oc cho', 'khon nan', 'con di',
    // English & inflections
    'motherfuck(?:er|ers|ing|in|a|as)?',
    'bullshit(?:ting|ter)?',
    'jackass(?:es)?',
    'dumbass(?:es)?',
    'dipshit(?:s)?',
    'asshole(?:s)?',
    'fuck(?:s|ed|er|ers|ing|in|wit|head|face)?',
    'bitch(?:es|ed|ing|y)?',
    'shit(?:s|ty|ting|ted|head|hole)?',
    'bastard(?:s)?',
    'cock(?:s|sucker|suckers)?',
    'dick(?:s|head|heads)?',
    'pussies', 'pussy',
    'whore(?:s)?',
    'slut(?:s|ty)?',
    'nigg(?:a|as|er|ers)',
    'faggot(?:s)?',
    'retard(?:ed|s)?',
    'wanker(?:s)?',
    'prick(?:s)?',
    'twat(?:s)?',
    'cunt(?:s)?',
    // Vietnamese single terms (unambiguous / diacritic-aware)
    'đcmm', 'đkmm', 'đmm', 'đcm', 'đkm', 'đm',
    'địt', 'đụ', 'đéo', 'đếch', 'lồn', 'cặc', 'buồi', 'cứt', 'đĩ',
    'vcl', 'vkl', 'dmm', 'dcm', 'dkm', 'clm', 'cml'
];

const PROFANITY_REGEX = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${PROFANITY_TERMS.join('|')})(?![\\p{L}\\p{N}_])`,
    'giu'
);

const LRC_TAG_REGEX = /(\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]|<\d{1,3}:\d{2}(?:\.\d{1,3})?>)/g;
const WORD_CHARS_REGEX = /[\p{L}\p{N}]+/gu;

/** Masks an individual token preserving first/last letters (e.g. `fuck` -> `f**k`, `đm` -> `đ*`). */
export function maskWord(word) {
    if (!word) return word;
    return String(word).replace(WORD_CHARS_REGEX, (token) => {
        const chars = Array.from(token);
        if (chars.length <= 1) return token;
        if (chars.length === 2) return chars[0] + '*';
        return chars[0] + '*'.repeat(chars.length - 2) + chars[chars.length - 1];
    });
}

/** Replaces English and Vietnamese profanity with standard first/last-letter masking. */
export function censorProfanity(text) {
    if (!text) return text;
    PROFANITY_REGEX.lastIndex = 0;
    return String(text).replace(PROFANITY_REGEX, (match) => maskWord(match));
}

function censorTagSeparatedLine(line) {
    const segments = line.split(LRC_TAG_REGEX);
    for (let i = 0; i < segments.length; i += 2) {
        segments[i] = censorProfanity(segments[i]);
    }

    const tokens = [];
    let shadow = '';
    for (let segIdx = 0; segIdx < segments.length; segIdx += 2) {
        WORD_CHARS_REGEX.lastIndex = 0;
        let m;
        while ((m = WORD_CHARS_REGEX.exec(segments[segIdx])) !== null) {
            const shadowStart = shadow.length;
            shadow += (shadowStart > 0 ? ' ' : '') + m[0];
            tokens.push({
                segIdx,
                start: m.index,
                end: m.index + m[0].length,
                shadowStart: shadowStart > 0 ? shadowStart + 1 : 0,
                shadowEnd: shadow.length,
                word: m[0]
            });
        }
    }

    if (tokens.length < 2) return segments.join('');

    PROFANITY_REGEX.lastIndex = 0;
    const maskedIndices = new Set();
    let match;
    while ((match = PROFANITY_REGEX.exec(shadow)) !== null) {
        const mStart = match.index;
        const mEnd = mStart + match[0].length;
        for (let t = 0; t < tokens.length; t++) {
            if (tokens[t].shadowEnd > mStart && tokens[t].shadowStart < mEnd) maskedIndices.add(t);
        }
    }
    if (maskedIndices.size === 0) return segments.join('');

    const bySegment = new Map();
    for (const idx of maskedIndices) {
        const tok = tokens[idx];
        if (!bySegment.has(tok.segIdx)) bySegment.set(tok.segIdx, []);
        bySegment.get(tok.segIdx).push(tok);
    }
    for (const [segIdx, list] of bySegment) {
        let updated = segments[segIdx];
        for (let k = list.length - 1; k >= 0; k--) {
            const { start, end, word } = list[k];
            updated = updated.slice(0, start) + maskWord(word) + updated.slice(end);
        }
        segments[segIdx] = updated;
    }
    return segments.join('');
}

/** Censors raw LRC strings once on ingestion while keeping `[mm:ss.xx]` and `<mm:ss.xx>` tags untouched. */
export function censorLrcText(lrcString) {
    if (!lrcString) return lrcString;
    return String(lrcString).split('\n').map(censorTagSeparatedLine).join('\n');
}
