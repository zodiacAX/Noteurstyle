const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 implementation
function makeCrcTable() {
  let c;
  const crcTable = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c;
  }
  return crcTable;
}

const crcTable = makeCrcTable();

function crc32(buf) {
  let crc = 0 ^ (-1);
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xFF];
  }
  return (crc ^ (-1)) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const toCrc = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(toCrc);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createPng(width, height, drawFn) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // 8 bits per channel
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0; // Deflate
  ihdrData[11] = 0; // Filter
  ihdrData[12] = 0; // No interlace
  const ihdrChunk = makeChunk('IHDR', ihdrData);

  // Scanlines with filter byte 0
  const scanlines = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (1 + width * 4);
    scanlines[rowOffset] = 0; // Filter None
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = drawFn(x, y, width, height);
      scanlines[pixelOffset] = r;
      scanlines[pixelOffset + 1] = g;
      scanlines[pixelOffset + 2] = b;
      scanlines[pixelOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(scanlines);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Icon Drawing Function: Modern rounded square with vibrant indigo-violet gradient,
// a clean paper sheet with folded corner and pencil/lines motif
function drawIconPixel(x, y, size) {
  const r = size * 0.22; // border radius
  const margin = Math.max(1, Math.floor(size * 0.06));
  const innerW = size - margin * 2;
  const innerH = size - margin * 2;
  const px = x - margin;
  const py = y - margin;

  // Check if inside rounded rectangle
  let insideCard = false;
  if (px >= 0 && px < innerW && py >= 0 && py < innerH) {
    const dx = Math.min(px, innerW - 1 - px);
    const dy = Math.min(py, innerH - 1 - py);
    if (dx < r && dy < r) {
      const dist = Math.hypot(r - dx, r - dy);
      insideCard = dist <= r;
    } else {
      insideCard = true;
    }
  }

  if (!insideCard) {
    return [0, 0, 0, 0]; // transparent
  }

  // Gradient: Indigo (79, 70, 229) -> Violet (147, 51, 234) -> Cyan accent
  const t = (x + y) / (size * 2);
  let red = Math.round(79 * (1 - t) + 147 * t);
  let green = Math.round(70 * (1 - t) + 51 * t + 30 * (1 - Math.abs(0.5 - t)));
  let blue = Math.round(229 * (1 - t) + 234 * t);

  // Add subtle glossy border highlight
  const isTopEdge = py <= 1;
  if (isTopEdge) {
    red = Math.min(255, red + 40);
    green = Math.min(255, green + 40);
    blue = Math.min(255, blue + 40);
  }

  // Notebook paper shape inside
  const paperLeft = size * 0.24;
  const paperRight = size * 0.76;
  const paperTop = size * 0.22;
  const paperBottom = size * 0.78;
  const paperR = size * 0.08;

  const inPaper = (x >= paperLeft && x <= paperRight && y >= paperTop && y <= paperBottom);
  if (inPaper) {
    // Folded top-right corner check
    const foldSize = size * 0.16;
    const isFoldArea = (x >= paperRight - foldSize) && (y <= paperTop + foldSize);
    const foldDiagonal = (paperRight - x) + (y - paperTop);

    if (isFoldArea && foldDiagonal <= foldSize) {
      // Background behind cut fold
      return [red, green, blue, 255];
    } else if (isFoldArea && Math.abs(foldDiagonal - foldSize) < 1.2) {
      // Fold crease shadow
      return [200, 205, 230, 255];
    }

    // Horizontal notebook lines
    const line1Y = size * 0.40;
    const line2Y = size * 0.52;
    const line3Y = size * 0.64;
    const lineThick = Math.max(1, Math.floor(size * 0.04));

    const isLine1 = Math.abs(y - line1Y) <= lineThick / 2 && x >= paperLeft + size * 0.10 && x <= paperRight - size * 0.10;
    const isLine2 = Math.abs(y - line2Y) <= lineThick / 2 && x >= paperLeft + size * 0.10 && x <= paperRight - size * 0.16;
    const isLine3 = Math.abs(y - line3Y) <= lineThick / 2 && x >= paperLeft + size * 0.10 && x <= paperRight - size * 0.22;

    if (isLine1 || isLine2 || isLine3) {
      // Indigo accent lines on note
      return [99, 102, 241, 255];
    }

    // Checkmark or star dot on line 1 for visual flair
    if (size >= 32 && Math.abs(y - line1Y) <= lineThick && Math.abs(x - (paperLeft + size * 0.06)) <= lineThick) {
      return [16, 185, 129, 255]; // green bullet check
    }

    // White paper note body
    return [255, 255, 255, 250];
  }

  // Floating pen / spark accent if size is 48 or 128
  if (size >= 48) {
    const sparkX = size * 0.80;
    const sparkY = size * 0.22;
    const distSpark = Math.hypot(x - sparkX, y - sparkY);
    if (distSpark < size * 0.06) {
      return [250, 204, 21, 255]; // Golden spark
    }
  }

  return [red, green, blue, 255];
}

const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

[16, 32, 48, 128].forEach(size => {
  const buf = createPng(size, size, (x, y) => drawIconPixel(x, y, size));
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), buf);
  console.log(`Generated icon${size}.png (${buf.length} bytes)`);
});
