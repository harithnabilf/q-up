import { expect, test } from 'vitest';
import { fitName, posterSvg, wrapText } from '../src/lib/qrPoster.js';

// Every letter is about 0.6 wide at font size 1.
const measure = (text) => text.length * 0.6;

test('the queue name cannot break the SVG file', () => {
  const name = `Tom & <script>"it's"</script>`;
  const svg = posterSvg({ name, qrSvg: '<svg viewBox="0 0 1 1"></svg>', logo: 'data:,', measure });
  expect(svg).not.toContain('<script>');
  expect(svg).toContain('&#38;');
  expect(svg).toContain('&#60;script&#62;');
});

test('a long name is split into lines and made smaller until it fits', () => {
  expect(fitName('"Kopi Satu"', measure)).toEqual({ size: 12, lines: ['"Kopi Satu"'] });

  const names = ['x'.repeat(60), 'word '.repeat(12).trim(), 'A very long name for a small shop'];
  for (const name of names) {
    const { size, lines } = fitName(name, measure);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(' ')).toBe(name);
    for (const line of lines) expect(measure(line) * size).toBeLessThanOrEqual(160);
  }
});

test('wrapText never loses a word', () => {
  expect(wrapText('one two three', 7, (text) => text.length)).toEqual(['one two', 'three']);
});
