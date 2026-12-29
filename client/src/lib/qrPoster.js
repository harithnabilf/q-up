// Makes the A4 page with the QR code, as an SVG file. All sizes are in millimetres.
const PAGE = { width: 210, height: 297 };
const CENTER = PAGE.width / 2;
const TEXT_WIDTH = 160;
const LOGO_SIZE = 40;
const QR_SIZE = 90;
const NAME_SIZE = 12;
const MAX_LINES = 3;
const FONT = "Inter, -apple-system, 'Segoe UI', sans-serif";

const escapeXml = (text) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// Splits a text into lines. A single word that is too long stays whole, it is shrunk later.
export function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`;
    if (lines.length > 0 && measure(longer) <= maxWidth) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

// Finds the largest font size that fits, up to NAME_SIZE. `measure` gives the width at size 1.
export function fitName(name, measure) {
  for (let size = NAME_SIZE; ; size -= 0.5) {
    const lines = wrapText(name, TEXT_WIDTH / size, measure);
    const fits = lines.every((line) => measure(line) * size <= TEXT_WIDTH);
    if ((fits && lines.length <= MAX_LINES) || size <= 1) return { size, lines };
  }
}

export function posterSvg({ name, qrSvg, logo, measure }) {
  const { size, lines } = fitName(`"${name}"`, measure);
  const nameLines = lines.map(
    (line, index) =>
      `<text x="${CENTER}" y="${222 + index * size * 1.25}" font-size="${size}">${escapeXml(line)}</text>`,
  );
  const qr = qrSvg.replace(
    '<svg ',
    `<svg x="${CENTER - QR_SIZE / 2}" y="100" width="${QR_SIZE}" height="${QR_SIZE}" `,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}mm" height="${PAGE.height}mm" viewBox="0 0 ${PAGE.width} ${PAGE.height}">
<style>@page { size: A4; margin: 0 } text { font-family: ${FONT}; font-weight: bold; text-anchor: middle }</style>
<rect width="100%" height="100%" fill="#fff"/>
<image x="${CENTER - LOGO_SIZE / 2}" y="44" width="${LOGO_SIZE}" height="${LOGO_SIZE}" href="${logo}"/>
<text x="${CENTER}" y="92" font-size="9">Queue-Up!</text>
${qr}
<text x="${CENTER}" y="204" font-size="6">Scan to join the queue</text>
${nameLines.join('\n')}
</svg>
`;
}

async function loadAsDataUrl(path) {
  const blob = await (await fetch(path)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function textMeasurer() {
  const context = document.createElement('canvas').getContext('2d');
  context.font = "bold 100px 'Inter Variable', sans-serif";
  return (text) => context.measureText(text).width / 100;
}

export async function downloadPoster(queue, link) {
  // The QR code library is only loaded when someone needs it.
  const [{ default: QRCode }, logo] = await Promise.all([
    import('qrcode'),
    loadAsDataUrl('/logo512.png'),
  ]);
  const qrSvg = await QRCode.toString(link, { type: 'svg', errorCorrectionLevel: 'H', margin: 1 });
  const svg = posterSvg({ name: queue.name, qrSvg, logo, measure: textMeasurer() });

  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = `q-up-${queue.id}.svg`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
