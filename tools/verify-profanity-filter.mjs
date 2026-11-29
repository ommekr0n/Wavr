import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maskWord, censorProfanity, censorLrcText } from '../js/modules/profanity-filter.js';
import { getLrcPreviewSnippet, createLrcBlob } from '../js/modules/lrc-fetcher.js';
import { parseLyrics } from '../js/modules/lyric-parser.js';

test('maskWord preserves casing, first/last letters, and Unicode diacritics', () => {
    assert.equal(maskWord('fuck'), 'f**k');
    assert.equal(maskWord('Fuck!'), 'F**k!');
    assert.equal(maskWord('BULLSHIT'), 'B******T');
    assert.equal(maskWord('đm'), 'đ*');
    assert.equal(maskWord('địt'), 'đ*t');
});

test('censorProfanity masks English and Vietnamese profanity with punctuation intact', () => {
    assert.equal(censorProfanity('Fuck this bitch, motherfucker!'), 'F**k this b***h, m**********r!');
    assert.equal(censorProfanity('bitching all night'), 'b******g all night');
    assert.equal(censorProfanity('địt mẹ kiếp vcl óc chó'), 'đ*t m* k**p v*l ó* c*ó');
    assert.equal(censorProfanity('đụ má lồn cặc đéo đm'), 'đ* má l*n c*c đ*o đ*');
    assert.equal(censorProfanity('thằng chó đẻ khốn nạn'), 't***g c*ó đ* k**n n*n');
    assert.equal(censorProfanity('(fuck!)'), '(f**k!)');
});

test('censorProfanity avoids Scunthorpe false positives on clean EN/VN words', () => {
    const cleanText = 'Classic assessment hello DM me lớn cắt đẹp tình yêu';
    assert.equal(censorProfanity(cleanText), cleanText);
});

test('censorLrcText censors standard and enhanced LRC including multi-word phrases across word tags', () => {
    const standard = '[00:05.50]Fuck it all, đồ chó đẻ!';
    assert.equal(censorLrcText(standard), '[00:05.50]F**k it all, đ* c*ó đ*!');

    const enhanced = '[00:10.00]<00:10.00>Bitch <00:10.40>địt <00:10.80>mẹ <00:11.20>kiếp<00:11.60>';
    const censoredEnhanced = censorLrcText(enhanced);
    assert.equal(censoredEnhanced, '[00:10.00]<00:10.00>B***h <00:10.40>đ*t <00:10.80>m* <00:11.20>k**p<00:11.60>');

    const parsed = parseLyrics(censoredEnhanced);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].isEnhanced, true);
    assert.equal(parsed[0].text, 'B***h đ*t m* k**p');
    assert.deepEqual(
        parsed[0].words.map(w => ({ word: w.word, time: w.time, endTime: w.endTime })),
        [
            { word: 'B***h', time: 10.0, endTime: 10.4 },
            { word: 'đ*t', time: 10.4, endTime: 10.8 },
            { word: 'm*', time: 10.8, endTime: 11.2 },
            { word: 'k**p', time: 11.2, endTime: 11.6 }
        ]
    );
});

test('lrc-fetcher censors preview snippets and downloaded/auto-matched blobs cleanly', async () => {
    const snippet = getLrcPreviewSnippet('[00:01.00]Fuck this\n[00:04.00]đồ chó đẻ');
    assert.equal(snippet, 'F**k this / đ* c*ó đ*');

    const blob = createLrcBlob('[00:01.00]Shit happens');
    assert.equal(await blob.text(), '[00:01.00]S**t happens');
});

test('censoring runs only on one-time LRC ingestion and not inside lyric-parser playback path', () => {
    const parserSrc = readFileSync('js/modules/lyric-parser.js', 'utf8');
    assert.doesNotMatch(parserSrc, /profanity-filter/);

    for (const p of [
        'js/modules/profanity-filter.js',
        'js/modules/lrc-fetcher.js',
        'js/features/library/UploadHandler.js',
        'js/features/library/TrackEditValidation.js',
        'js/features/library/SongCardDropHandler.js',
        'js/main.js'
    ]) {
        assert.doesNotMatch(readFileSync(p, 'utf8'), /console\.log\(/);
    }
});
