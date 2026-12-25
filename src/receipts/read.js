// Getting a receipt ready and reading it. All of it happens on this device: the photo is never sent
// anywhere to be read. The reader is big (about 5 MB), so it is only downloaded when it is first needed.
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import languageUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** The most the server takes, after encryption. */
const MAX_BYTES = 4_000_000;
/** Big enough to read the small print, small enough to store hundreds. */
const MAX_WIDTH = 1300;
const MAX_HEIGHT = 2600;
const GOOD_SIZE = 450_000;

async function drawImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_WIDTH / img.naturalWidth, MAX_HEIGHT / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch (e) {
    throw new Error("That picture couldn't be opened. Try a JPG, PNG or PDF.", { cause: e });
  } finally {
    URL.revokeObjectURL(url);
  }
}
const asJpeg = (canvas, quality) =>
  new Promise((done, fail) =>
    canvas.toBlob(
      (blob) => (blob ? done(blob) : fail(new Error("That picture couldn't be saved."))),
      'image/jpeg',
      quality,
    ),
  );

/**
 * A photo is made smaller, which also drops the place and time it was taken. A PDF is kept as it is.
 * @param {File} file
 * @returns {Promise<{ bytes: Uint8Array, type: string, name: string, canvas: HTMLCanvasElement | null }>}
 */
export async function prepareReceipt(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf) {
    if (file.size > MAX_BYTES) throw new Error('That PDF is over 4 MB. Try a photo or a screenshot of it instead.');
    return { bytes: new Uint8Array(await file.arrayBuffer()), type: 'application/pdf', name: file.name, canvas: null };
  }
  const canvas = await drawImage(file);
  let blob = await asJpeg(canvas, 0.8);
  for (const quality of [0.65, 0.5]) if (blob.size > GOOD_SIZE) blob = await asJpeg(canvas, quality);
  const name = file.name.replace(/\.\w+$/, '') + '.jpg';
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg', name, canvas };
}

const absolute = (url) => new URL(url, location.href).href;

async function textOfPhoto(canvas) {
  const { createWorker } = (await import('tesseract.js')).default;
  const worker = await createWorker('eng', 1, {
    workerPath: absolute(workerUrl),
    corePath: absolute(coreUrl),
    // it adds "/eng.traineddata.gz" itself; after a "?" that is ignored, so the file keeps its own address
    langPath: absolute(languageUrl) + '?file=',
    workerBlobURL: false, // the site's rules only allow scripts from the site itself
    cacheMethod: 'none', // the browser already keeps the file
    errorHandler: (e) => console.warn('Receipt reader', e),
  });
  try {
    // one block of text: the only setting that keeps an amount on the same line as its name
    await worker.setParameters({ tessedit_pageseg_mode: /** @type {any} */ ('6') });
    return (await worker.recognize(canvas)).data.text;
  } finally {
    await worker.terminate();
  }
}

async function textOfPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const loading = pdfjs.getDocument({ data: bytes.slice() }); // it takes the bytes over, so give it a copy
  try {
    const pdf = await loading.promise;
    const lines = [];
    for (let n = 1; n <= Math.min(pdf.numPages, 5); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      // pieces at the same height are one line, whatever order they were drawn in
      const rows = new Map();
      for (const item of items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 3);
        const key = [y, y + 1, y - 1].find((k) => rows.has(k)) ?? y;
        rows.set(key, [...(rows.get(key) || []), { x: item.transform[4], text: item.str }]);
      }
      [...rows]
        .sort(([a], [b]) => b - a)
        .forEach(([, row]) =>
          lines.push(
            row
              .sort((a, b) => a.x - b.x)
              .map((piece) => piece.text)
              .join(' '),
          ),
        );
    }
    return lines.join('\n');
  } finally {
    await loading.destroy();
  }
}

/** Long enough for an old phone on a slow connection. After that the person types the amount in. */
const GIVE_UP = 60_000;

/** The text on a prepared receipt. Empty for a PDF that is only a picture. */
export function textOf({ bytes, canvas }) {
  let timer;
  const tooLong = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new Error('Reading the receipt took too long')), GIVE_UP);
  });
  return Promise.race([canvas ? textOfPhoto(canvas) : textOfPdf(bytes), tooLong]).finally(() => clearTimeout(timer));
}
