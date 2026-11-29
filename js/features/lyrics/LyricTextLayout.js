/** Shared lyric line segmentation and orphan-word layout helpers. */

export function splitParenthesisLines(text) {
    if (!text) return '';
    const processed = text.replace(/([^\n(]*?)\s*\(([^)]*)\)\s*([.,;:!?]?)\s*/g, (match, before, inside, punc) => {
        const parenthesisText = `(${inside})`;
        if (parenthesisText.length > 3) {
            const cleanBefore = before.trim() + (punc ? punc : '');
            return cleanBefore + '\n' + parenthesisText + '\n';
        }
        return before + ' ' + parenthesisText + (punc ? punc : '') + ' ';
    });
    return processed.replace(/\n+/g, '\n').trim();
}

export function preventOrphanWords(text, { splitLongLines = true } = {}) {
    const processedText = splitParenthesisLines(text);
    if (!processedText) return '';

    const rawLines = processedText.split('\n');
    if (!splitLongLines) {
        return rawLines.map(line => {
            const words = line.trim().split(/ +/);
            if (words.length <= 3) return line;
            const lastWords = words.splice(-3).join('\u00A0');
            return words.join(' ') + ' ' + lastWords;
        }).join('\n');
    }

    const resultLines = [];
    rawLines.forEach(lineText => {
        const trimmed = lineText.trim();
        if (!trimmed) return;
        if (trimmed.startsWith('(')) {
            resultLines.push(trimmed);
            return;
        }
        const words = trimmed.split(/\s+/);
        if (words.length > 7) {
            const mid = Math.ceil(words.length / 2);
            resultLines.push(words.slice(0, mid).join(' '));
            resultLines.push(words.slice(mid).join(' '));
        } else {
            resultLines.push(trimmed);
        }
    });
    return resultLines.join('\n');
}
