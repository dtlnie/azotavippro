import JSZip from 'jszip';
import mammoth from 'mammoth';
import type {
  ExamOption,
  ExamQuestion,
  GradedQuestionDetail,
  ParseResult,
  QuestionAnswerValue,
  QuestionType,
  TrueFalseItem,
} from '../types/exam';
import { compressDataUrlImage } from './imageCompress';

interface StyledRun {
  text: string;
  bold: boolean;
  underline: boolean;
  isRedOrAccent: boolean;
  highlighted: boolean;
  image?: string;
}

interface ParsedParagraph {
  text: string;
  runs: StyledRun[];
  images: string[];
}

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const TF_LABELS = ['a', 'b', 'c', 'd'];

/**
 * Parse one or more MCQ option labels (A-H) from an answer string like:
 * "A, C", "A; C; D", "A và C", "A C", "AC", "B".
 * Avoids mistaking Vietnamese words like "ba", "ca", "da" for option keys.
 */
function parseMultiOptionLabels(raw: string): string[] | null {
  const cleaned = raw
    .replace(/\*{1,2}/g, '')
    .replace(/^\s*[\(\[]?\s*/, '')
    .replace(/[\s\.\)\]]*$/, '')
    .trim();
  if (!cleaned) return null;

  // Compact uppercase-only multi-key like "AC", "ABD", "BCDE"
  if (/^[A-H]{2,8}$/.test(cleaned)) {
    return Array.from(new Set(cleaned.split(''))).sort((a, b) => a.localeCompare(b));
  }

  // Single letter (case-insensitive)
  if (/^[A-Ha-h]$/.test(cleaned)) {
    return [cleaned.toUpperCase()];
  }

  // Delimited list: "A, C", "A; B; D", "A và C", "A / C", "A & C", "A + C", "A C"
  if (/^[A-Ha-h](?:(?:\s*[,;\/&+]\s*|\s+và\s+|\s+)[A-Ha-h])+$/i.test(cleaned)) {
    const tokens = cleaned
      .split(/\s*[,;\/&+]\s*|\s+và\s+|\s+/i)
      .map((t) => t.trim().toUpperCase())
      .filter((t) => /^[A-H]$/.test(t));
    if (tokens.length > 0) {
      return Array.from(new Set(tokens)).sort((a, b) => a.localeCompare(b));
    }
  }

  return null;
}

function isMultiSelectPrompt(prompt: string): boolean {
  return /(?:chọn\s+(?:nhiều|tất\s*cả(?:\s+các)?|các|những|\d+)\s+(?:đáp\s*án|phương\s*án|lựa\s*chọn)(?:\s+đúng)?|có\s+thể\s+chọn\s+nhiều|multiple\s+(?:answers?|select)|select\s+all\s+that\s+apply)/i.test(
    prompt
  );
}

function makeId(prefix = 'q'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

function normalizeWhitespace(s: string): string {
  return s
    .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r/g, '')
    .trim();
}

function cleanDisplayText(s: string): string {
  return s
    .replace(/\t+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}

function normalizeShortAnswer(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/,/g, '.');
}

function isRedOrAccentHex(colorHex: string | null | undefined): boolean {
  if (!colorHex) return false;
  const clean = colorHex.replace('#', '').trim().toUpperCase();
  if (clean === 'AUTO' || clean === '000000' || clean === '111111' || clean === '222222' || clean === '333333') {
    return false;
  }
  if (!/^[0-9A-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  // Common Vietnamese exam key colors: red, crimson, orange-red, vivid green, or vivid blue (non-dark-gray)
  const isRed = r >= 160 && g <= 95 && b <= 95;
  const isGreen = g >= 130 && r <= 110 && b <= 110;
  const isBlueKey = b >= 165 && r <= 75 && g <= 135;
  const isOrange = r >= 200 && g >= 70 && g <= 160 && b <= 60;
  return isRed || isGreen || isBlueKey || isOrange;
}

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function getAttrAnyNs(el: Element, localName: string): string | null {
  return (
    el.getAttributeNS(REL_NS, localName) ||
    el.getAttribute(`r:${localName}`) ||
    el.getAttribute(`o:${localName}`) ||
    el.getAttribute(localName)
  );
}

function normalizeZipTargetPath(target: string): string {
  const cleaned = target.replace(/\\/g, '/').trim();
  if (cleaned.startsWith('/')) return cleaned.slice(1);
  const raw = cleaned.startsWith('word/') ? cleaned : `word/${cleaned}`;
  const parts: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

/**
 * Extract paragraphs with rich formatting flags (underline, bold, red/accent color, highlight, inline & VML images)
 * directly from Word's OOXML (word/document.xml) in exact document order.
 */
async function flattenPngOnWhite(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/png')) return dataUrl;
  if (typeof document === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(dataUrl);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

type DetectedMediaKind = 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'svg' | 'wmf' | 'emf' | 'gzip' | 'unknown';

function detectMediaKind(buffer: ArrayBuffer): DetectedMediaKind {
  const u8 = new Uint8Array(buffer);
  if (u8.length < 4) return 'unknown';
  // GZIP (.wmz / .emz)
  if (u8[0] === 0x1f && u8[1] === 0x8b) return 'gzip';
  // PNG
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'png';
  // JPEG
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
  // GIF
  if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return 'gif';
  // BMP
  if (u8[0] === 0x42 && u8[1] === 0x4d) return 'bmp';
  // WEBP
  if (
    u8.length >= 12 &&
    u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
    u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50
  ) {
    return 'webp';
  }
  // Placeable WMF (D7 CD C6 9A)
  if (u8[0] === 0xd7 && u8[1] === 0xcd && u8[2] === 0xc6 && u8[3] === 0x9a) return 'wmf';
  // Standard WMF (01 00 09 00 or 02 00 09 00)
  if ((u8[0] === 0x01 || u8[0] === 0x02) && u8[1] === 0x00 && u8[2] === 0x09 && u8[3] === 0x00) {
    return 'wmf';
  }
  // EMF (record type 1 + ' EMF' signature at offset 40)
  if (
    u8.length >= 44 &&
    u8[0] === 0x01 && u8[1] === 0x00 && u8[2] === 0x00 && u8[3] === 0x00 &&
    u8[40] === 0x20 && u8[41] === 0x45 && u8[42] === 0x4d && u8[43] === 0x46
  ) {
    return 'emf';
  }
  // Check SVG text header
  const head = new TextDecoder('utf-8', { fatal: false }).decode(u8.slice(0, Math.min(256, u8.length))).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  return 'unknown';
}

async function inflateGzipIfNeeded(rawBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const u8 = new Uint8Array(rawBuffer);
  if (u8.length < 2 || u8[0] !== 0x1f || u8[1] !== 0x8b) return rawBuffer;
  if (typeof DecompressionStream === 'undefined') return rawBuffer;
  try {
    const stream = new Response(rawBuffer).body?.pipeThrough(new DecompressionStream('gzip'));
    if (!stream) return rawBuffer;
    return await new Response(stream).arrayBuffer();
  } catch {
    return rawBuffer;
  }
}

async function convertVectorMetafileToDataUrl(
  rawBuffer: ArrayBuffer,
  maxWidth: number,
  quality: number
): Promise<string | null> {
  if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > 5_200_000) return null;
  const inflated = await inflateGzipIfNeeded(rawBuffer);
  if (inflated.byteLength === 0 || inflated.byteLength > 8_000_000) return null;

  try {
    const { convertMetafileToDataUrl, convertMetafileToSvgDataUrl } = await import(
      'emf-converter'
    );
    const boundedMaxWidth = Math.max(200, Math.min(maxWidth, 1000));

    // Attempt 1: Crisp antialiased raster cropped to ink bounds
    try {
      const png = await convertMetafileToDataUrl(inflated, {
        maxWidth: boundedMaxWidth,
        dpiScale: 2,
        gdiAntialias: true,
        viewport: 'bounds',
      });
      if (png) {
        const flattened = await flattenPngOnWhite(png);
        return await compressDataUrlImage(flattened, maxWidth, quality);
      }
    } catch {
      // fall through to attempt 2
    }

    // Attempt 2: Use declared picture frame (recovers old WMF/EMF with unusual rclBounds)
    try {
      const pngFrame = await convertMetafileToDataUrl(inflated, {
        maxWidth: boundedMaxWidth,
        dpiScale: 1,
        gdiAntialias: false,
        viewport: 'frame',
      });
      if (pngFrame) {
        const flattened = await flattenPngOnWhite(pngFrame);
        return await compressDataUrlImage(flattened, maxWidth, quality);
      }
    } catch {
      // fall through to SVG fallback
    }

    // Attempt 3: Pure vector SVG data URL (ideal for legacy MathType equations & line art)
    try {
      const svg = await convertMetafileToSvgDataUrl(inflated, {
        maxWidth: boundedMaxWidth,
      });
      if (svg && svg.length < 220_000) return svg;
    } catch {
      // fall through
    }

    return null;
  } catch {
    return null;
  }
}

async function extractDocxParagraphs(
  arrayBuffer: ArrayBuffer
): Promise<{
  paragraphs: ParsedParagraph[];
  imageCount: number;
  convertedVectorCount: number;
  skippedVectorCount: number;
}> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Không tìm thấy nội dung word/document.xml trong file .docx.');
  }

  const docXml = await docXmlFile.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(docXml, 'application/xml');

  // Parse image relationships (rId -> target path -> compressed dataURL)
  const relPathMap: Record<string, string> = {};
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('text');
    const relsDoc = parser.parseFromString(relsXml, 'application/xml');
    const relNodes = Array.from(relsDoc.getElementsByTagName('Relationship'));
    for (const rel of relNodes) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      const type = (rel.getAttribute('Type') || '').toLowerCase();
      const targetMode = rel.getAttribute('TargetMode') || '';
      const hasMediaExt = /\.(?:png|jpe?g|gif|webp|svg|wmf|emf|wmz|emz|bmp|tif|tiff)$/i.test(
        target || ''
      );
      if (
        id &&
        target &&
        targetMode !== 'External' &&
        (type.includes('image') || type.includes('picture') || hasMediaExt)
      ) {
        relPathMap[id] = normalizeZipTargetPath(target);
      }
    }
  }

  // Lazy load & compress only images that are actually referenced in document.xml
  const relMap: Record<string, string> = {};
  let convertedVectorCount = 0;
  let skippedVectorCount = 0;
  const totalUniqueRefs = Object.keys(relPathMap).length;
  const targetMaxWidth = totalUniqueRefs > 12 ? 680 : totalUniqueRefs > 6 ? 780 : 900;
  const targetQuality = totalUniqueRefs > 12 ? 0.66 : totalUniqueRefs > 6 ? 0.72 : 0.78;

  const resolveImage = async (rId: string): Promise<string | null> => {
    if (relMap[rId]) return relMap[rId];
    const normalizedPath = relPathMap[rId];
    if (!normalizedPath) return null;

    const mediaFile = zip.file(normalizedPath);
    if (!mediaFile) return null;

    const ext = normalizedPath.split('.').pop()?.toLowerCase() || '';
    const isVectorExt = ext === 'wmf' || ext === 'emf' || ext === 'wmz' || ext === 'emz';
    const rawBuffer = await mediaFile.async('arraybuffer');
    if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > 5_200_000) return null;

    const detectedKind = detectMediaKind(rawBuffer);
    if (
      isVectorExt ||
      detectedKind === 'wmf' ||
      detectedKind === 'emf' ||
      detectedKind === 'gzip'
    ) {
      const converted = await convertVectorMetafileToDataUrl(
        rawBuffer,
        targetMaxWidth,
        targetQuality
      );
      if (!converted) {
        skippedVectorCount++;
        return null;
      }
      convertedVectorCount++;
      relMap[rId] = converted;
      return converted;
    }

    const mime =
      detectedKind === 'jpeg' || ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : detectedKind === 'gif' || ext === 'gif'
          ? 'image/gif'
          : detectedKind === 'webp' || ext === 'webp'
            ? 'image/webp'
            : detectedKind === 'bmp' || ext === 'bmp'
              ? 'image/bmp'
              : detectedKind === 'svg' || ext === 'svg'
                ? 'image/svg+xml'
                : 'image/png';

    const bytes = new Uint8Array(rawBuffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    const rawDataUrl = `data:${mime};base64,${base64}`;
    const compressed =
      mime === 'image/svg+xml' || mime === 'image/gif'
        ? rawDataUrl
        : await compressDataUrlImage(rawDataUrl, targetMaxWidth, targetQuality);
    relMap[rId] = compressed;
    return compressed;
  };



  const paragraphs: ParsedParagraph[] = [];
  let imageCount = 0;

  const extractRunProps = (rNode: Element): Omit<StyledRun, 'text'> => {
    const rPr = Array.from(rNode.children).find((el) => el.localName === 'rPr');
    if (!rPr) {
      return { bold: false, underline: false, isRedOrAccent: false, highlighted: false };
    }
    const children = Array.from(rPr.children);

    const bNode = children.find((el) => el.localName === 'b');
    const bold = Boolean(
      bNode &&
        bNode.getAttribute('w:val') !== '0' &&
        bNode.getAttribute('w:val') !== 'false' &&
        bNode.getAttribute('val') !== '0' &&
        bNode.getAttribute('val') !== 'false'
    );

    const uNode = children.find((el) => el.localName === 'u');
    const uVal = uNode?.getAttribute('w:val') ?? uNode?.getAttribute('val') ?? '';
    const underline = Boolean(uNode && uVal !== 'none' && uVal !== '0' && uVal !== 'false');

    const colorNode = children.find((el) => el.localName === 'color');
    const colorVal = colorNode?.getAttribute('w:val') ?? colorNode?.getAttribute('val');
    const isRedOrAccent = isRedOrAccentHex(colorVal);

    const hlNode = children.find((el) => el.localName === 'highlight');
    const hlVal = hlNode?.getAttribute('w:val') ?? hlNode?.getAttribute('val');
    const shdNode = children.find((el) => el.localName === 'shd');
    const shdFill = shdNode?.getAttribute('w:fill') ?? shdNode?.getAttribute('fill');
    const hasShd = Boolean(
      shdFill &&
        shdFill.toUpperCase() !== 'AUTO' &&
        shdFill.toUpperCase() !== 'FFFFFF' &&
        shdFill.toUpperCase() !== 'NONE'
    );
    const highlighted = Boolean((hlVal && hlVal !== 'none') || hasShd);

    return { bold, underline, isRedOrAccent, highlighted };
  };

  const extractImagesFromElement = async (
    node: Element,
    allowFallback = true
  ): Promise<string[]> => {
    const found: string[] = [];
    const seenIds = new Set<string>();

    const walkForImages = async (el: Element, includeTxbx: boolean) => {
      if (!includeTxbx && el.localName === 'txbxContent') return;

      if (el.localName === 'AlternateContent') {
        const choice = Array.from(el.children).find((c) => c.localName === 'Choice');
        const fallback = Array.from(el.children).find((c) => c.localName === 'Fallback');
        const before = found.length;
        if (choice) {
          await walkForImages(choice, includeTxbx);
        }
        // Crucial for legacy Word files: if mc:Choice has only a DrawingML vector shape (no blip),
        // mc:Fallback often holds the rendered <w:pict><v:shape><v:imagedata r:id="..."/> (WMF/EMF/PNG)!
        if (found.length === before && fallback && allowFallback) {
          await walkForImages(fallback, includeTxbx);
        }
        return;
      }

      if (el.localName === 'Fallback' && !allowFallback) return;

      if (el.localName === 'blip') {
        const rId = getAttrAnyNs(el, 'embed') || getAttrAnyNs(el, 'link');
        if (rId && !seenIds.has(rId)) {
          seenIds.add(rId);
          const dataUrl = await resolveImage(rId);
          if (dataUrl) found.push(dataUrl);
        }
        return;
      }

      if (el.localName === 'imagedata') {
        const rId =
          getAttrAnyNs(el, 'id') ||
          getAttrAnyNs(el, 'relid') ||
          el.getAttribute('r:id') ||
          el.getAttribute('o:relid');
        if (rId && !seenIds.has(rId)) {
          seenIds.add(rId);
          const dataUrl = await resolveImage(rId);
          if (dataUrl) found.push(dataUrl);
        }
        return;
      }

      for (const child of Array.from(el.children)) {
        await walkForImages(child, includeTxbx);
      }
    };

    await walkForImages(node, false);
    if (found.length === 0) {
      await walkForImages(node, true);
    }
    return found;
  };

  const walkParagraph = async (pNode: Element) => {
    // Build segments split on soft line breaks (<w:br/>, <w:cr/>) in exact document order
    const segments: Array<{ runs: StyledRun[]; images: string[] }> = [{ runs: [], images: [] }];
    const currentSeg = () => segments[segments.length - 1];

    const appendText = (text: string, props: Omit<StyledRun, 'text'>) => {
      if (!text) return;
      currentSeg().runs.push({ text, ...props });
    };

    const walkInlineNode = async (el: Element) => {
      const name = el.localName;
      // Ignore fallback/deleted/comment XML branches
      if (name === 'Fallback' || name === 'del' || name === 'proofErr' || name === 'pPr') return;

      if (name === 'r') {
        const props = extractRunProps(el);
        for (const child of Array.from(el.children)) {
          const cName = child.localName;
          if (cName === 't') {
            appendText(child.textContent || '', props);
          } else if (cName === 'tab') {
            appendText('\t', props);
          } else if (cName === 'br' || cName === 'cr') {
            segments.push({ runs: [], images: [] });
          } else if (cName === 'drawing' || cName === 'pict' || cName === 'object' || cName === 'AlternateContent') {
            const imgs = await extractImagesFromElement(child);
            if (imgs.length > 0) {
              currentSeg().images.push(...imgs);
              imageCount += imgs.length;
            }
          }
        }
        return;
      }

      if (name === 'hyperlink' || name === 'ins' || name === 'smartTag' || name === 'sdt' || name === 'sdtContent' || name === 'Choice') {
        for (const child of Array.from(el.children)) {
          await walkInlineNode(child);
        }
        return;
      }

      if (name === 'AlternateContent') {
        const beforeImgs = currentSeg().images.length;
        const choice = Array.from(el.children).find((c) => c.localName === 'Choice');
        const fallback = Array.from(el.children).find((c) => c.localName === 'Fallback');
        if (choice) {
          await walkInlineNode(choice);
        }
        // If Choice didn't yield any image (e.g. old vector shape or equation wrapper), extract Fallback images!
        if (currentSeg().images.length === beforeImgs && fallback) {
          const fbImgs = await extractImagesFromElement(fallback, true);
          if (fbImgs.length > 0) {
            currentSeg().images.push(...fbImgs);
            imageCount += fbImgs.length;
          }
        }
        return;
      }

      if (name === 'drawing' || name === 'pict' || name === 'object') {
        const imgs = await extractImagesFromElement(el);
        if (imgs.length > 0) {
          currentSeg().images.push(...imgs);
          imageCount += imgs.length;
        }
      }
    };

    for (const child of Array.from(pNode.children)) {
      await walkInlineNode(child);
    }

    for (const seg of segments) {
      const fullText = seg.runs.map((r) => r.text).join('');
      if (fullText.trim() || seg.images.length > 0) {
        paragraphs.push({
          text: fullText,
          runs: seg.runs,
          images: seg.images,
        });
      }
    }
  };

  // Walk body direct children (paragraphs and tables recursively in document order)
  const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0];
  if (body) {
    const walkContainer = async (container: Element) => {
      for (const child of Array.from(container.children)) {
        if (child.localName === 'p') {
          await walkParagraph(child);
        } else if (child.localName === 'tbl') {
          const rows = Array.from(child.children).filter((el) => el.localName === 'tr');
          for (const row of rows) {
            const cells = Array.from(row.children).filter((el) => el.localName === 'tc');

            // Detect genuine compact answer-key table rows ONLY (never merge MCQ option tables like |A. 1|B. 2| or |1|2|3|4|)
            const rawCells = cells.map((tc) => normalizeWhitespace(tc.textContent || ''));
            const hasDrawingInRow =
              row.getElementsByTagNameNS('*', 'blip').length > 0 ||
              row.getElementsByTagNameNS('*', 'imagedata').length > 0 ||
              row.getElementsByTagNameNS('*', 'pict').length > 0 ||
              row.getElementsByTagNameNS('*', 'object').length > 0;
            const looksLikeOptionRow = rawCells.some((c) =>
              /^\*?[A-H]\s*[\.\)\:\/]\s*/i.test(c)
            );
            const isExplicitKeyPairCell = (c: string) =>
              /^\d{1,3}\s*[\.\)\-:\s]?\s*(?:[A-H](?:\s*[,;\/]\s*[A-H])*|[A-H]{2,4})$/i.test(c);
            const isAllSingleLetters =
              rawCells.length >= 3 &&
              rawCells.every((c) => /^(?:[A-H]|[A-H](?:\s*[,;\/]\s*[A-H])+|[A-H]{2,4})$/.test(c));
            const isSequentialNumbers =
              rawCells.length >= 3 &&
              rawCells.every((c) => /^\d{1,3}\.?$/.test(c)) &&
              parseInt(rawCells[0], 10) >= 1 &&
              parseInt(rawCells[1], 10) === parseInt(rawCells[0], 10) + 1 &&
              parseInt(rawCells[rawCells.length - 1], 10) > 4;
            const hasAnswerKeyRow =
              !hasDrawingInRow &&
              !looksLikeOptionRow &&
              rawCells.length >= 2 &&
              rawCells.every((c) => c.length <= 16) &&
              (rawCells.filter(isExplicitKeyPairCell).length >= 2 ||
                isAllSingleLetters ||
                isSequentialNumbers);

            if (hasAnswerKeyRow) {
              const joined = rawCells.filter(Boolean).join('  ');
              if (joined) {
                paragraphs.push({
                  text: joined,
                  runs: [
                    {
                      text: joined,
                      bold: false,
                      underline: false,
                      isRedOrAccent: false,
                      highlighted: false,
                    },
                  ],
                  images: [],
                });
              }
            } else {
              for (const tc of cells) {
                await walkContainer(tc);
              }
            }
          }
        } else if (child.localName === 'sdt' || child.localName === 'sdtContent') {
          await walkContainer(child);
        }
      }
    };
    await walkContainer(body);
  }

  return { paragraphs, imageCount, convertedVectorCount, skippedVectorCount };
}

/**
 * Determine whether a run marker covering an option label (e.g. "A." or "A") has answer-key formatting.
 */
function detectStyleAtCharRange(
  runs: StyledRun[],
  startIdx: number,
  endIdx: number
): { underline: boolean; isRedOrAccent: boolean; highlighted: boolean; bold: boolean } {
  let cursor = 0;
  let underline = false;
  let isRedOrAccent = false;
  let highlighted = false;
  let bold = false;
  let matchedChars = 0;
  let boldChars = 0;

  for (const r of runs) {
    const rStart = cursor;
    const rEnd = cursor + r.text.length;
    if (rEnd > startIdx && rStart < endIdx) {
      const overlap = Math.min(rEnd, endIdx) - Math.max(rStart, startIdx);
      matchedChars += overlap;
      if (r.text.slice(Math.max(0, startIdx - rStart), Math.min(r.text.length, endIdx - rStart)).trim()) {
        if (r.underline) underline = true;
        if (r.isRedOrAccent) isRedOrAccent = true;
        if (r.highlighted) highlighted = true;
        if (r.bold) boldChars += overlap;
      }
    }
    cursor = rEnd;
  }

  bold = matchedChars > 0 && boldChars >= matchedChars * 0.6;
  return { underline, isRedOrAccent, highlighted, bold };
}

/**
 * Parse a trailing answer key block (e.g. "ĐÁP ÁN: 1.A 2.B 3.C" or table "1A 2B 3C" or "Câu 1: A").
 */
function extractAnswerKeyBlock(lines: string[]): {
  bodyLines: string[];
  answerMap: Record<number, { type: 'mcq' | 'multi_mcq' | 'tf' | 'short'; value: string }>;
  foundAnswerBlock: boolean;
} {
  const strongKeyHeaderRegex =
    /^(?:\*{0,2})\s*(?:BẢNG\s+ĐÁP\s+ÁN|HƯỚNG\s+DẪN\s+CHẤM|ANSWER\s+KEY)\s*(?::|\-|\.|–)?\s*(?:\*{0,2})$/i;
  const genericKeyHeaderRegex =
    /^(?:\*{0,2})\s*(?:ĐÁP\s+ÁN\s*(?:VÀ\s*HƯỚNG\s*DẪN|CHI\s*TIẾT|THAM\s*KHẢO)?|KEY)\s*(?::|\-|\.|–)?\s*(?:\*{0,2})$/i;

  const parseKeyLines = (keyLines: string[]) => {
    const map: Record<number, { type: 'mcq' | 'multi_mcq' | 'tf' | 'short'; value: string }> = {};
    const joinedKey = keyLines.join('\n');
    let m: RegExpExecArray | null;

    // Pattern 0a: delimited multi-MCQ keys like "1. A, C", "Câu 1: A, C, D", "1. A và C", "1: A; C"
    const multiDelimRegex =
      /(?:^|[\s;|])(?:Câu|Bài|Question)?\s*(\d{1,3})\s*(?:[\.\)\-:\s]+)\s*([A-H](?:\s*[,;\/&+]\s*[A-H]|\s+và\s+[A-H])+)(?=$|[\s;|])/gi;
    while ((m = multiDelimRegex.exec(joinedKey)) !== null) {
      const num = parseInt(m[1], 10);
      const parsed = parseMultiOptionLabels(m[2]);
      if (parsed && parsed.length >= 2) {
        map[num] = { type: 'multi_mcq', value: parsed.join(',') };
      }
    }

    // Pattern 0b: compact uppercase multi-MCQ keys like "1. AC", "1. ABD", "1AC", "Câu 2: BD"
    const multiCompactRegex =
      /(?:^|[\s,;|])(?:Câu|Bài|Question)?\s*(\d{1,3})\s*[\.\)\-:\s]*([A-H]{2,8})(?=$|[\s,;|])/g;
    while ((m = multiCompactRegex.exec(joinedKey)) !== null) {
      const num = parseInt(m[1], 10);
      const parsed = parseMultiOptionLabels(m[2]);
      if (parsed && parsed.length >= 2 && !map[num]) {
        map[num] = { type: 'multi_mcq', value: parsed.join(',') };
      }
    }

    // Pattern 1: compact single MCQ keys like "1.A", "1. A", "1A", "Câu 1: A", "1 - B", "1) D"
    const mcqRegex =
      /(?:^|[\s,;|])(?:Câu|Bài|Question)?\s*(\d{1,3})\s*(?:[\.\)\-:\s]+)\s*([A-H])(?=$|[\s,;|])/gi;
    while ((m = mcqRegex.exec(joinedKey)) !== null) {
      const num = parseInt(m[1], 10);
      const letter = m[2].toUpperCase();
      if (!map[num]) {
        map[num] = { type: 'mcq', value: letter };
      }
    }

    // Pattern 2: super-compact pairs without separator: "1A 2B 3C"
    const compactRegex = /\b(\d{1,3})([A-H])\b/gi;
    while ((m = compactRegex.exec(joinedKey)) !== null) {
      const num = parseInt(m[1], 10);
      const letter = m[2].toUpperCase();
      if (!map[num]) {
        map[num] = { type: 'mcq', value: letter };
      }
    }

    // Pattern 3: table-style two rows where row 1 is numbers and row 2 is letters (or compact multi-keys)
    const cleanedKeyLines = keyLines.map((l) => normalizeWhitespace(l)).filter(Boolean);
    for (let i = 0; i < cleanedKeyLines.length - 1; i++) {
      const row1 = cleanedKeyLines[i].split(/\s+/);
      const row2 = cleanedKeyLines[i + 1].split(/\s+/);
      if (
        row1.length >= 2 &&
        row1.length === row2.length &&
        row1.every((t) => /^\d{1,3}\.?$/.test(t)) &&
        row2.every((t) => /^[A-H](?:[,;\/][A-H])*$|^[A-H]{2,4}$/.test(t))
      ) {
        row1.forEach((nToken, idx) => {
          const num = parseInt(nToken.replace('.', ''), 10);
          const parsed = parseMultiOptionLabels(row2[idx]);
          if (parsed && parsed.length >= 2) {
            map[num] = { type: 'multi_mcq', value: parsed.join(',') };
          } else if (parsed && parsed.length === 1) {
            map[num] = { type: 'mcq', value: parsed[0] };
          }
        });
      }
    }

    // Pattern 4: GDPT 2018 True/False keys like "Câu 1: a-Đ, b-S, c-Đ, d-S" or short answers
    for (const kl of cleanedKeyLines) {
      const tfLineMatch = kl.match(/^(?:Câu|Bài)?\s*(\d{1,3})\s*[:\.\-\)]\s*(.+)$/i);
      if (tfLineMatch) {
        const num = parseInt(tfLineMatch[1], 10);
        const rest = tfLineMatch[2].trim();
        const tfMatches = Array.from(
          rest.matchAll(/([abcd])\s*[:\-\)\s]\s*(Đ|D|S|Đúng|Sai|True|False|T|F)/gi)
        );
        if (tfMatches.length >= 2) {
          const serialized = tfMatches
            .map((tm) => {
              const k = tm[1].toLowerCase();
              const v = /^[đdt]/i.test(tm[2]) ? 'T' : 'F';
              return `${k}:${v}`;
            })
            .join(',');
          map[num] = { type: 'tf', value: serialized };
          continue;
        }

        if (
          !map[num] &&
          !parseMultiOptionLabels(rest) &&
          !/\b\d+[A-H]\b/i.test(rest) &&
          rest.length <= 24
        ) {
          map[num] = { type: 'short', value: rest };
        }
      }
    }

    return map;
  };

  // Search from end, only accept a block that truly contains multiple question keys (avoid cutting off a single question's "Đáp án:")
  for (let i = lines.length - 1; i > 0; i--) {
    const line = normalizeWhitespace(lines[i]);
    if (!line) continue;
    const isStrong = strongKeyHeaderRegex.test(line);
    const isGeneric = genericKeyHeaderRegex.test(line);
    if (!isStrong && !isGeneric) continue;

    const candidateLines = lines.slice(i + 1);
    const candidateMap = parseKeyLines(candidateLines);
    const keyCount = Object.keys(candidateMap).length;
    if ((isStrong && keyCount >= 1) || keyCount >= 2) {
      return {
        bodyLines: lines.slice(0, i),
        answerMap: candidateMap,
        foundAnswerBlock: true,
      };
    }
  }

  return { bodyLines: lines, answerMap: {}, foundAnswerBlock: false };
}

// Helper logic moved into extractAnswerKeyBlock above

interface InlineOptionMatch {
  raw: string;
  label: string;
  content: string;
  hasAsterisk: boolean;
  startIdx: number;
  markerEndIdx: number;
  contentEndIdx: number;
}

/**
 * Pick the longest clean strictly sequential option chain (e.g. A->B->C->D, or A->B, or C->D).
 * When multiple candidates share the same label (e.g. "A. Điểm B. nằm giữa   B. Điểm C."),
 * prefer candidates with a stronger delimiter boundary (tab / multi-space / start / non-noun-prefix).
 */
function pickSequentialChain<
  T extends { label: string; markerStart: number; score?: number }
>(matches: T[]): T[] {
  if (matches.length <= 1) return matches;

  const buildFrom = (startIdx: number): T[] => {
    const chain: T[] = [matches[startIdx]];
    let expectedCode = matches[startIdx].label.charCodeAt(0) + 1;
    let i = startIdx + 1;

    while (i < matches.length) {
      const code = matches[i].label.charCodeAt(0);
      if (code !== expectedCode) {
        i++;
        continue;
      }
      // Gather all consecutive candidates for expectedCode before the next sequential label appears
      const candidates: T[] = [];
      let j = i;
      while (j < matches.length && matches[j].label.charCodeAt(0) <= expectedCode) {
        if (matches[j].label.charCodeAt(0) === expectedCode) {
          candidates.push(matches[j]);
        }
        j++;
      }
      // Pick the candidate with the highest boundary score (tie-break: earliest)
      let bestCand = candidates[0];
      for (const c of candidates) {
        if ((c.score ?? 0) > (bestCand.score ?? 0)) {
          bestCand = c;
        }
      }
      chain.push(bestCand);
      expectedCode++;
      i = j;
    }

    return chain;
  };

  let best: T[] = [];
  let bestScore = -Infinity;
  for (let i = 0; i < matches.length; i++) {
    const chain = buildFrom(i);
    const totalScore = chain.reduce((acc, item) => acc + (item.score ?? 0), 0);
    const betterLength = chain.length > best.length;
    const sameLenBetterScore = chain.length === best.length && totalScore > bestScore;
    const sameLenStartsEarlier =
      chain.length === best.length &&
      totalScore === bestScore &&
      best.length > 0 &&
      chain[0].label === 'A' &&
      best[0].label !== 'A';
    if (betterLength || sameLenBetterScore || sameLenStartsEarlier) {
      best = chain;
      bestScore = totalScore;
    }
  }

  return best;
}

/**
 * Split a line containing one or multiple inline MCQ options, handling:
 * - Tab or multi-space separated: "A. 1    B. 2    C. 3    D. 4"
 * - Missing space before next label: "A. Hà Nội.B. Huế.C. Đà Nẵng.D. TP.HCM" or "A.10B.20C.30D.40"
 * - Missing space after dot: "A.10  B.20"
 * - Slash/paren/colon separators: "A) ...", "A/ ...", "(A) ..."
 * - Markdown bold/bullet prefixes: "**A.** 10", "• A. 10", "*A. 10"
 */
function splitInlineMcqOptions(
  line: string,
  options?: { allowSingleAtEnd?: boolean; expectedNextLabel?: string }
): InlineOptionMatch[] {
  // Match option label NOT preceded by an ASCII letter (prevents matching "AB.", "THPT.", "subB.")
  // Allows start-of-line, whitespace, tab, digits, or punctuation (.,;:?!)•–—*-
  // Use (?:\*\*)? (exact 2 stars) before (\*)? so single "*" marker in "*A." is captured instead of swallowed!
  const markerRegex =
    /(?:^|(?<=[\s\t.,;:?!)\]"'•–—])|(?<=\d))(?:\*\*)?(\*)?([A-H])\s*(\*)?(?:\*\*)?\s*([\.\)\:\/])(?:\*\*)?(?=\s|$|[^\s\.])/g;

  const rawMatches: Array<{
    label: string;
    hasAsterisk: boolean;
    markerStart: number;
    markerEnd: number;
    sep: string;
    score: number;
  }> = [];

  const geometryPrefixRegex =
    /(?:điểm|đường|thẳng|cạnh|góc|đoạn|tam\s*giác|mặt|hình|tia|vectơ|vector|tại|qua|nhóm|lớp|phòng|khu|hạng|cấp|loại|bạn|người|câu|phần|mục|bước|phép|hệ|mệnh\s*đề)\s+$/i;

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(line)) !== null) {
    const leadStar = m[1] === '*';
    const label = m[2];
    const trailStar = m[3] === '*';
    const sep = m[4];
    const matchStart = m.index;
    const matchEnd = m.index + m[0].length;

    const nextChar = line[matchEnd] || '';
    const prevChar = matchStart > 0 ? line[matchStart - 1] : '';
    if (sep === '/' && nextChar && nextChar !== ' ' && nextChar !== '\t') continue;
    if (/[A-Za-zÀ-ỹ]/.test(prevChar)) continue;
    if (sep === ':' && /\d/.test(prevChar)) continue;

    // Score delimiter strength so real option boundaries beat mid-text "Điểm B."
    const beforeSlice = line.slice(Math.max(0, matchStart - 16), matchStart);
    let score = 1;
    if (matchStart === 0) score = 5;
    else if (beforeSlice.endsWith('\t')) score = 5;
    else if (/[ \t]{2,}$/.test(beforeSlice)) score = 4;
    else if (/[;?!]\s*$/.test(beforeSlice)) score = 3;
    else if (/[.,]\s*$/.test(beforeSlice)) score = 2;
    else if (/\d$/.test(beforeSlice)) score = 3; // e.g. "A.10B.20"
    if (geometryPrefixRegex.test(beforeSlice)) score -= 4;

    rawMatches.push({
      label,
      hasAsterisk: leadStar || trailStar,
      markerStart: matchStart,
      markerEnd: matchEnd,
      sep,
      score,
    });
  }

  // Also detect "(A) ..." / "(B) ..." style inline options if none matched above
  if (rawMatches.length === 0) {
    const parenRegex = /(?:^|(?<=[\s\t.,;:?!]))(\*)?\(([A-H])\)(\*)?(?=\s|$|[^\s])/g;
    while ((m = parenRegex.exec(line)) !== null) {
      rawMatches.push({
        label: m[2],
        hasAsterisk: m[1] === '*' || m[3] === '*',
        markerStart: m.index,
        markerEnd: m.index + m[0].length,
        sep: '()',
        score: m.index === 0 ? 5 : 2,
      });
    }
  }

  if (rawMatches.length === 0) return [];

  // Choose the cleanest sequential chain
  const chain = rawMatches.length > 1 ? pickSequentialChain(rawMatches) : rawMatches;

  if (chain.length === 1) {
    const only = chain[0];
    const prefixBefore = line.slice(0, only.markerStart).replace(/[\s\t•–—\-*]+/g, '');
    const isAtLineStart = prefixBefore.length === 0;
    const isExpectedContinuation =
      Boolean(options?.expectedNextLabel) && only.label === options?.expectedNextLabel;
    const isQuestionInlineA =
      Boolean(options?.allowSingleAtEnd) && only.label === 'A' && only.markerStart > 0;

    if (!isAtLineStart && !isQuestionInlineA && !(isExpectedContinuation && only.markerStart <= 4)) {
      return [];
    }
  } else {
    // If multiple options on one line, verify the chain starts plausibly (A..E) and has no huge bogus gap
    const firstCode = chain[0].label.charCodeAt(0);
    if (chain.length === 2) {
      // Allow A+B, C+D, E+F, G+H or continuation right after expectedNextLabel
      const pairOk =
        firstCode === 'A'.charCodeAt(0) ||
        firstCode === 'C'.charCodeAt(0) ||
        firstCode === 'E'.charCodeAt(0) ||
        firstCode === 'G'.charCodeAt(0) ||
        (Boolean(options?.expectedNextLabel) && chain[0].label === options?.expectedNextLabel);
      if (!pairOk) return [];
    }
  }

  // Ensure each extracted option doesn't accidentally match if separated by nothing inside prompt like "H₂O. A."
  // Wait: stripping trailing delimiter (like `;` or `,` or extra spaces) between glued options gives super clean text!
  return chain.map((x, idx) => {
    const nextStart = idx < chain.length - 1 ? chain[idx + 1].markerStart : line.length;
    let content = line.slice(x.markerEnd, nextStart).trim();
    if (idx < chain.length - 1) {
      // Trim trailing tab/spaces and lone separator semicolon placed purely between glued options
      content = content.replace(/[\t ]+$/, '').replace(/\s*;\s*$/, '').trim();
    }
    return {
      raw: line.slice(x.markerStart, nextStart),
      label: x.label,
      content,
      hasAsterisk: x.hasAsterisk,
      startIdx: x.markerStart,
      markerEndIdx: x.markerEnd,
      contentEndIdx: nextStart,
    };
  });
}

/**
 * Split a line containing one or multiple inline True/False statements:
 * e.g. "a) Ý 1   b) Ý 2   c) Ý 3   d) Ý 4" or "a. Ý 1  b. Ý 2"
 */
function splitInlineTfItems(
  line: string
): Array<{ label: string; content: string; hasAsterisk: boolean; startIdx: number }> {
  const regex = /(?:^|(?<=[\s\t.;?!]))(?:\*\*)?(\*)?([a-d])(?:\*\*)?\s*([\)\.])(?:\*\*)?(?=\s|$|[^\s\.])/g;
  const rawMatches: Array<{
    label: string;
    hasAsterisk: boolean;
    markerStart: number;
    markerEnd: number;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    const prevChar = m.index > 0 ? line[m.index - 1] : '';
    if (/[A-Za-zÀ-ỹ\d]/.test(prevChar)) continue;
    rawMatches.push({
      label: m[2].toLowerCase(),
      hasAsterisk: m[1] === '*',
      markerStart: m.index,
      markerEnd: m.index + m[0].length,
    });
  }

  if (rawMatches.length === 0) return [];
  const chain = rawMatches.length > 1 ? pickSequentialChain(rawMatches) : rawMatches;

  if (chain.length === 1) {
    const prefixBefore = line.slice(0, chain[0].markerStart).replace(/[\s\t•–—\-*]+/g, '');
    if (prefixBefore.length > 0) return [];
    // Single lowercase "a." requires explicit `)` or a space right after `.` so we don't split normal abbreviations
    const only = chain[0];
    const sepChar = line.slice(only.markerStart, only.markerEnd);
    const nextChar = line[only.markerEnd] || '';
    if (sepChar.includes('.') && !sepChar.includes(')') && nextChar && nextChar !== ' ' && nextChar !== '\t') {
      return [];
    }
  } else {
    // Multiple inline TF items should be at least 2 sequential lowercase labels starting at 'a' or 'c'
    const first = chain[0].label;
    if (first !== 'a' && first !== 'c') return [];
  }

  return chain.map((x, idx) => {
    const nextStart = idx < chain.length - 1 ? chain[idx + 1].markerStart : line.length;
    let content = line.slice(x.markerEnd, nextStart).trim();
    if (idx < chain.length - 1) {
      content = content.replace(/[\t ]+$/, '').replace(/\s*;\s*$/, '').trim();
    }
    return {
      label: x.label,
      content,
      hasAsterisk: x.hasAsterisk,
      startIdx: x.markerStart,
    };
  });
}

function appendImagesToQuestion(q: ExamQuestion, newImages: string[]) {
  if (newImages.length === 0) return;
  const list = q.images ? [...q.images] : q.image ? [q.image] : [];
  for (const img of newImages) {
    if (!img) continue;
    if (!list.includes(img) && list.length < 6) {
      list.push(img);
    }
  }
  if (list.length > 0) {
    q.images = list;
    q.image = list[0];
  }
}

/**
 * Strip K12Online metadata tags like [SAQ], [TFQ], [MCQ], [NB], [TH], [VD], [VDC] from start of prompt.
 */
function stripK12Tags(promptText: string): {
  cleanPrompt: string;
  forcedType: QuestionType | null;
} {
  let text = promptText.trim();
  let forcedType: QuestionType | null = null;
  const tagLoopRegex = /^\[([A-Za-zÀ-ỹ0-9_/\s]{1,12})\]\s*/;

  for (let i = 0; i < 4; i++) {
    const match = text.match(tagLoopRegex);
    if (!match) break;
    const tag = match[1].trim().toUpperCase();
    if (tag === 'SAQ' || tag === 'TLN' || tag === 'SHORT') {
      forcedType = 'short_answer';
    } else if (tag === 'TFQ' || tag === 'DS' || tag === 'ĐS') {
      forcedType = 'true_false';
    } else if (tag === 'MAQ' || tag === 'MULTI' || tag === 'MMCQ' || tag === 'NL' || tag === 'NHIEU') {
      forcedType = 'multi_mcq';
    } else if (tag === 'MCQ' || tag === 'TN') {
      forcedType = 'mcq';
    }
    text = text.slice(match[0].length).trim();
  }

  return { cleanPrompt: text, forcedType };
}

function coreParseParagraphs(paragraphs: ParsedParagraph[], sourceFormatHint: string[]): ParseResult {
  const rawLines = paragraphs.map((p) => p.text);
  const { bodyLines, answerMap, foundAnswerBlock } = extractAnswerKeyBlock(rawLines);
  const trimmedParagraphs = paragraphs.slice(0, bodyLines.length);

  const questions: ExamQuestion[] = [];
  const warnings: string[] = [];
  const formatNotes = new Set<string>(sourceFormatHint);
  if (foundAnswerBlock) {
    formatNotes.add('Đã nhận diện bảng đáp án cuối đề');
  }

  const partSectionRegex =
    /^(?:\*{0,2})\s*(?:PHẦN|PART|SECTION|BÀI)\s+([IVXLC]+|\d+)\s*(?:\*{0,2})\s*(?:[\.\:\-–\)]\s*(.*)|$)/i;
  // Standalone Roman numeral section headers common in English & Vietnamese exams:
  // "I. LISTENING", "II. Read the following passage...", "III. READING", "IV. Mark the letter..."
  // Guard against pronoun "I", "I.e.", "V.v.", "V.d."
  const romanSectionRegex =
    /^(?:\*{0,2})\s*(I{1,3}|IV|VI{0,3}|IX|XI{0,3}|XIV|XV|XVI{0,3}|XIX|XX)\s*(?:\*{0,2})\s*([\.\:\)\-–])\s*(?:\*{0,2})\s*(.*)$/;
  const readingInstructionStarterRegex =
    /^(?:\*{0,2})\s*(?:Read\s+the\s+following\s+(?:passage|text|article|advertisement|announcement|leaflet|email|letter|dialogue|conversation|notice|brochure|story|report|extract)|Mark\s+the\s+letter\s+[A-H]|Choose\s+the\s+(?:best|correct|most\s+suitable)\s+(?:answer|option|word|phrase|sentence)|Fill\s+in\s+(?:each|the)\s+(?:blank|gap)|Complete\s+the\s+(?:following\s+)?(?:passage|sentences?|dialogue|text)|Đọc\s+(?:kỹ\s+)?(?:đoạn\s*văn|bài\s*đọc|văn\s*bản)|Hoàn\s+thành\s+(?:đoạn\s*văn|câu)|Chọn\s+đáp\s+án\s+đúng\s+cho\s+(?:các\s+câu|mỗi\s+câu)|Task\s+\d+\s*[:\.\-–]|Exercise\s+\d+\s*[:\.\-–])/i;
  const topBannerIgnoreRegex =
    /^(?:\*{0,2})\s*(?:SỞ\s+GD|TRƯỜNG\s+(?:THPT|THCS|TIỂU\s+HỌC|ĐẠI\s+HỌC)|BỘ\s+GIÁO\s+DỤC|KỲ\s+THI|ĐỀ\s+(?:KIỂM\s+TRA|THI|CHÍNH\s+THỨC|MINH\s+HỌA)|MÔN\s*[:\-]|THỜI\s+GIAN\s+LÀM\s+BÀI|MÃ\s+ĐỀ|HỌ\s+VÀ\s+TÊN|SỐ\s+BÁO\s+DANH|LỚP\s*[:\-]|Đề\s+gồm\s+có|-{3,}|_{4,}|={3,}|PHỤ\s+LỤC)/i;

  const detectSectionHeader = (line: string): string | null => {
    const cleanLine = line.replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
    if (!cleanLine || cleanLine.length > 260) return null;

    if (partSectionRegex.test(cleanLine)) {
      return cleanLine;
    }

    const rm = cleanLine.match(romanSectionRegex);
    if (rm) {
      const roman = rm[1];
      const sep = rm[2];
      const rest = (rm[3] || '').trim();
      // Exclude abbreviations like "I.e.", "V.v.", "V.d."
      if (roman === 'I' && /^e\b/i.test(rest)) return null;
      if (roman === 'V' && /^(?:v|d)\b/i.test(rest)) return null;
      // Avoid mistaking single "X." in math variable or bullet for section header unless uppercase/title text follows
      if (sep === '.' && roman.length === 1 && rest.length > 0 && rest.length < 3) return null;
      if (roman.length === 1 && rest.length > 0 && !/^[A-ZÀ-Ỹ"“‘(\[]/.test(rest)) return null;
      return cleanLine;
    }

    return null;
  };

  // Require real punctuation separator after question number (prevents prose like "Câu 1 đã cho biết..." from splitting!)
  const questionStartRegex =
    /^(?:\*{0,2})\s*(?:Câu|Bài|Question)\s*(\d{1,3})\s*(?:\([^)]{1,24}\))?\s*(?:\*{0,2})\s*([\.\:\)\-])\s*(?:\*{0,2})\s*(.*)$/i;
  const questionBareHeaderRegex =
    /^(?:\*{0,2})\s*(?:Câu|Bài|Question|Q)\s*(\d{1,3})\s*(?:\([^)]{1,24}\))?\s*(?:\*{0,2})\s*(\[[A-Za-zÀ-ỹ0-9_/\s]{1,12}\].*)?$/i;
  const questionNoPunctStartRegex =
    /^(?:\*{0,2})\s*(?:Question|Câu)\s+(\d{1,3})\s+([A-ZÀ-Ỹ"“‘\[_].+)$/i;
  const qShortStartRegex =
    /^(?:\*{0,2})\s*Q\s*(\d{1,3})\s*(?:\([^)]{1,24}\))?\s*([\.\:\)])\s*(.*)$/;
  const numericStartRegex = /^(\d{1,3})\s*([\.\)])\s+(.+)$/;
  const explanationStartRegex =
    /^(?:\*{0,2})\s*(?:Lời\s*giải|Giải\s*thích|Hướng\s*dẫn(?:\s*giải)?|HDG?|Explanation)\s*(?:\*{0,2})\s*[\:\.\-]\s*(.*)$/i;
  // Require separator for Đáp án:/Đáp số:/Trả lời:/Kết quả:/Key:/ĐA: so prompts like "Chọn đáp án đúng nhất" aren't eaten!
  const inlineAnswerRegex =
    /^(?:\*{0,2})\s*(?:(?:Đáp\s*án|Đáp\s*số|Trả\s*lời|Kết\s*quả|Answer|Key|ĐA)\s*[\:\-\.]\s*(.+)|Chọn\s+([A-H](?:(?:\s*[,;\/&+]\s*|\s+và\s+)[A-H])*)(?:\s*[\.\)])?\s*)$/i;
  const standaloneAnswerHeaderRegex =
    /^(?:\*{0,2})\s*(?:Đáp\s*án|Đáp\s*số|Trả\s*lời|Kết\s*quả|Answer|Key|ĐA)\s*[\:\-\.]?\s*(?:\*{0,2})$/i;

  // Pre-scan: does the exam use explicit "Câu N:" / "Bài N." / "Question N:" headers?
  // When true, NEVER split on bare numeric lines like "1.", "2.", "3." inside prompts, passages or solutions!
  let explicitQuestionHeaderCount = 0;
  for (const p of trimmedParagraphs) {
    const l = normalizeWhitespace(p.text);
    if (
      questionStartRegex.test(l) ||
      qShortStartRegex.test(l) ||
      questionBareHeaderRegex.test(l) ||
      questionNoPunctStartRegex.test(l)
    ) {
      explicitQuestionHeaderCount++;
    }
  }
  const hasExplicitQuestionKeywords = explicitQuestionHeaderCount >= 1;

  let currentSection: string | undefined;
  let currentGroupId: string | undefined;
  let currentSectionType: QuestionType | null = null;
  let currentPassageLines: string[] = [];
  let currentPassageImages: string[] = [];
  let attachedImagesGroupIds = new Set<string>();
  let collectingPassage = false;
  let currentQ: ExamQuestion | null = null;
  let inExplanation = false;
  let awaitingInlineAnswer = false;
  let lastTarget: 'prompt' | 'option' | 'tf' | 'explanation' = 'prompt';
  let lastPromptLineEndedWithColon = false;
  let pendingImages: string[] = [];

  // Track multiple marked correct options per question (so *A. and *C. don't overwrite each other!)
  const correctSetByQ: Record<string, Set<string>> = {};
  const forcedMultiByQ: Record<string, boolean> = {};
  // Track which options had bold formatting inside each question (only treat bold as key when *some* not *all* options are bold)
  const boldOptionTracker: Record<string, Set<string>> = {};

  const finalizeQuestion = (q: ExamQuestion) => {
    q.prompt = q.prompt
      .split('\n')
      .map((l) => cleanDisplayText(l))
      .join('\n')
      .trim();
    q.options = q.options.map((o) => ({
      ...o,
      text: cleanDisplayText(o.text),
    }));
    q.tfItems = q.tfItems.map((it) => ({
      ...it,
      text: cleanDisplayText(it.text),
    }));
    if (q.explanation) {
      q.explanation = q.explanation
        .split('\n')
        .map((l) => cleanDisplayText(l))
        .join('\n')
        .trim();
    }

    const optionLabelSet = new Set(q.options.map((o) => o.label));
    const resolvedCorrect = new Set(
      Array.from(correctSetByQ[q.id] || []).filter((lbl) => optionLabelSet.has(lbl))
    );

    // Apply bold-only detection if no stronger marker was found
    if (q.options.length >= 2 && resolvedCorrect.size === 0) {
      const boldSet = new Set(
        Array.from(boldOptionTracker[q.id] || []).filter((lbl) => optionLabelSet.has(lbl))
      );
      if (boldSet.size >= 1 && boldSet.size < q.options.length) {
        boldSet.forEach((lbl) => resolvedCorrect.add(lbl));
        q.detectedBy = 'bold';
        formatNotes.add('Đã nhận diện đáp án in đậm');
      }
    }

    // Apply trailing answer key map if question still lacks key (try original subNumber if distinct, else global number)
    const mapped = answerMap[q.number] ?? (q.subNumber ? answerMap[q.subNumber] : undefined);
    if (mapped) {
      if (q.options.length >= 2 && resolvedCorrect.size === 0) {
        if (mapped.type === 'multi_mcq') {
          const valid = mapped.value.split(',').filter((lbl) => optionLabelSet.has(lbl));
          if (valid.length > 0) {
            valid.forEach((lbl) => resolvedCorrect.add(lbl));
            q.detectedBy = 'answer_key';
          }
        } else if (mapped.type === 'mcq' && optionLabelSet.has(mapped.value)) {
          resolvedCorrect.add(mapped.value);
          q.detectedBy = 'answer_key';
        }
      } else if (q.tfItems.length >= 2 && mapped.type === 'tf') {
        mapped.value.split(',').forEach((pair) => {
          const [k, v] = pair.split(':');
          const item = q.tfItems.find((it) => it.label === k);
          if (item && item.correct === null) {
            item.correct = v === 'T';
          }
        });
        if (!q.detectedBy) q.detectedBy = 'answer_key';
      } else if (q.options.length === 0 && q.tfItems.length === 0 && !q.shortAnswer && mapped.type === 'short') {
        q.shortAnswer = mapped.value;
        q.detectedBy = 'answer_key';
      }
    }

    // Auto-detect question type (including Azota-style multi_mcq checkbox questions)
    if (q.tfItems.length >= 2 && q.options.length === 0) {
      q.type = 'true_false';
    } else if (q.options.length >= 2) {
      const sortedCorrect = Array.from(resolvedCorrect).sort((a, b) => a.localeCompare(b));
      if (sortedCorrect.length >= 2 || forcedMultiByQ[q.id] || isMultiSelectPrompt(q.prompt)) {
        q.type = 'multi_mcq';
        q.correctOptions = sortedCorrect;
        q.correctOption = null;
        formatNotes.add('Đã nhận diện câu hỏi nhiều lựa chọn (checkbox)');
      } else {
        q.type = 'mcq';
        q.correctOption = sortedCorrect[0] || null;
        q.correctOptions = undefined;
      }
    } else if (q.tfItems.length === 0 && q.options.length === 0) {
      q.type = 'short_answer';
    }

    // Sync singular image with first entry of images array
    if (q.images && q.images.length > 0) {
      q.image = q.images[0];
    }

    // Only keep non-empty questions
    if (q.prompt || q.options.length > 0 || q.tfItems.length > 0 || (q.images && q.images.length > 0) || q.image) {
      questions.push(q);
    }
  };

  for (const para of trimmedParagraphs) {
    const rawLine = normalizeWhitespace(para.text);
    const hasImages = para.images.length > 0;

    if (!rawLine && !hasImages) continue;

    // 1. Check Section / Roman Numeral Header ("PHẦN I", "PART II", "I. LISTENING", "II. Read the following passage...")
    const detectedSection = detectSectionHeader(rawLine);
    if (detectedSection) {
      if (currentQ) {
        finalizeQuestion(currentQ);
        currentQ = null;
      }
      pendingImages = [];
      currentPassageLines = [];
      currentPassageImages = [];
      currentGroupId = makeId('grp');
      currentSection = detectedSection;
      collectingPassage = true;
      const lower = currentSection.toLowerCase();
      if (lower.includes('đúng sai') || lower.includes('đúng/sai') || lower.includes('true/false')) {
        currentSectionType = 'true_false';
      } else if (lower.includes('trả lời ngắn') || lower.includes('điền') || lower.includes('short')) {
        currentSectionType = 'short_answer';
      } else if (lower.includes('trắc nghiệm') || lower.includes('nhiều lựa chọn') || lower.includes('mark the letter') || lower.includes('choose the')) {
        currentSectionType = 'mcq';
      } else {
        currentSectionType = null;
      }
      if (hasImages) {
        currentPassageImages.push(...para.images);
      }
      formatNotes.add('Đã tách nhóm bài đọc / mục số La Mã');
      inExplanation = false;
      awaitingInlineAnswer = false;
      lastPromptLineEndedWithColon = false;
      continue;
    }

    // 1b. Anti-glue: standalone reading/task instruction line after an answered question starts a new reading group!
    if (
      currentQ &&
      (currentQ.options.length >= 2 || currentQ.tfItems.length >= 2 || Boolean(currentQ.shortAnswer)) &&
      readingInstructionStarterRegex.test(rawLine)
    ) {
      finalizeQuestion(currentQ);
      currentQ = null;
      pendingImages = [];
      currentGroupId = makeId('grp');
      currentSection = rawLine.replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
      currentPassageLines = [];
      currentPassageImages = hasImages ? [...para.images] : [];
      collectingPassage = true;
      currentSectionType = /mark\s+the\s+letter|choose\s+the/i.test(rawLine) ? 'mcq' : null;
      formatNotes.add('Đã tách nhóm bài đọc / hướng dẫn mới');
      inExplanation = false;
      awaitingInlineAnswer = false;
      lastPromptLineEndedWithColon = false;
      continue;
    }

    // 2. Check Question Start ("Câu 1:", "Question 1.", "Question 1 ...", or numeric "1." when exam has no explicit headers)
    const explicitMatch =
      rawLine.match(questionStartRegex) ||
      rawLine.match(qShortStartRegex) ||
      rawLine.match(questionBareHeaderRegex) ||
      rawLine.match(questionNoPunctStartRegex);

    let parsedStart: { num: number; rest: string } | null = null;
    if (explicitMatch) {
      const num = parseInt(explicitMatch[1], 10);
      // Group 3 holds rest for questionStartRegex/qShortStartRegex, group 2 for bare/no-punct header
      const rest = (explicitMatch.length >= 4 ? explicitMatch[3] : explicitMatch[2]) || '';
      parsedStart = { num, rest };
    } else if (!hasExplicitQuestionKeywords && !inExplanation) {
      const nm = rawLine.match(numericStartRegex);
      if (nm) {
        const num = parseInt(nm[1], 10);
        const rest = nm[3] || '';
        if (!currentQ) {
          // Don't prematurely split numbered paragraphs inside a reading passage if a passage started
          if (num <= 200 && !(collectingPassage && currentPassageLines.length > 0 && /_{3,}/.test(rest))) {
            parsedStart = { num, rest };
          }
        } else {
          const expected: number = (currentQ.subNumber ?? currentQ.number) + 1;
          const currentHasBodyOrOptions =
            currentQ.options.length >= 2 ||
            currentQ.tfItems.length >= 2 ||
            Boolean(currentQ.shortAnswer);
          const looksLikeSubList =
            !currentHasBodyOrOptions && (lastPromptLineEndedWithColon || /\b1[\.\)]\s/.test(currentQ.prompt));
          if (num === expected && !looksLikeSubList && currentQ.prompt.length > 0) {
            parsedStart = { num, rest };
          }
        }
      }
    }

    if (parsedStart) {
      const num: number = parsedStart.num;
      const rawRest = parsedStart.rest.replace(/^\*{1,2}/, '').trim();
      const { cleanPrompt: rest, forcedType } = stripK12Tags(rawRest);

      if (forcedType === 'short_answer') {
        formatNotes.add('Đã nhận diện thẻ [SAQ] câu trả lời ngắn kiểu K12Online');
      }

      if (currentQ) {
        finalizeQuestion(currentQ);
      }

      const id = makeId('q');
      correctSetByQ[id] = new Set();
      forcedMultiByQ[id] = forcedType === 'multi_mcq';
      boldOptionTracker[id] = new Set();

      const passageText = currentPassageLines.length > 0 ? currentPassageLines.join('\n').trim() : undefined;
      const shouldAttachPassageImgs =
        Boolean(currentGroupId) &&
        currentPassageImages.length > 0 &&
        !attachedImagesGroupIds.has(currentGroupId!);

      currentQ = {
        id,
        number: num || questions.length + 1,
        subNumber: num || undefined,
        groupId: currentGroupId,
        section: currentSection,
        passage: passageText,
        passageImages: shouldAttachPassageImgs ? currentPassageImages.slice(0, 4) : undefined,
        type: forcedType || currentSectionType || 'mcq',
        prompt: rest,
        options: [],
        correctOption: null,
        correctOptions: forcedType === 'multi_mcq' ? [] : undefined,
        tfItems: [],
        shortAnswer: null,
        explanation: '',
        detectedBy: null,
      };
      if (shouldAttachPassageImgs && currentGroupId) {
        attachedImagesGroupIds.add(currentGroupId);
      }
      if (pendingImages.length > 0) {
        appendImagesToQuestion(currentQ, pendingImages);
        pendingImages = [];
      }
      if (hasImages) {
        appendImagesToQuestion(currentQ, para.images);
      }
      inExplanation = false;
      awaitingInlineAnswer = false;
      lastTarget = 'prompt';
      lastPromptLineEndedWithColon = /:\s*$/.test(rest);

      // Check if options are inline right on the question line (supports "Question 1. A. ... B. ..." too!)
      if (rest && forcedType !== 'short_answer' && currentSectionType !== 'true_false') {
        const inlineOpts = splitInlineMcqOptions(rest, { allowSingleAtEnd: true });
        if (
          inlineOpts.length >= 2 ||
          (inlineOpts.length === 1 && inlineOpts[0].label === 'A')
        ) {
          currentQ.prompt = rest.slice(0, inlineOpts[0].startIdx).trim();
          const offsetInPara = para.text.indexOf(rest);
          for (const opt of inlineOpts) {
            currentQ.options.push({ label: opt.label, text: opt.content });
            if (opt.hasAsterisk) {
              correctSetByQ[id].add(opt.label);
              currentQ.correctOption = opt.label;
              if (!currentQ.detectedBy) currentQ.detectedBy = 'asterisk';
              formatNotes.add('Đã nhận diện đáp án đánh dấu *');
            } else if (offsetInPara >= 0) {
              const style = detectStyleAtCharRange(
                para.runs,
                offsetInPara + opt.startIdx,
                offsetInPara + opt.markerEndIdx
              );
              const contentStyle = detectStyleAtCharRange(
                para.runs,
                offsetInPara + opt.startIdx,
                offsetInPara + opt.contentEndIdx
              );
              if (style.underline) {
                correctSetByQ[id].add(opt.label);
                currentQ.correctOption = opt.label;
                if (!currentQ.detectedBy) currentQ.detectedBy = 'underline';
                formatNotes.add('Đã nhận diện đáp án gạch chân trong Word');
              } else if (style.highlighted) {
                correctSetByQ[id].add(opt.label);
                currentQ.correctOption = opt.label;
                if (!currentQ.detectedBy) currentQ.detectedBy = 'highlight';
                formatNotes.add('Đã nhận diện đáp án tô nền (highlight)');
              } else if (style.isRedOrAccent) {
                correctSetByQ[id].add(opt.label);
                currentQ.correctOption = opt.label;
                if (!currentQ.detectedBy) currentQ.detectedBy = 'color';
                formatNotes.add('Đã nhận diện đáp án tô màu (đỏ/xanh)');
              } else if (contentStyle.bold && style.bold) {
                boldOptionTracker[id].add(opt.label);
              }
            }
          }
          lastTarget = 'option';
          lastPromptLineEndedWithColon = false;
        }
      }
      continue;
    }

    // Collect reading passage / stimulus text appearing before the first Question/Câu in a section
    if (!currentQ) {
      if (rawLine && topBannerIgnoreRegex.test(rawLine) && !currentSection) {
        continue;
      }
      if (!currentSection && readingInstructionStarterRegex.test(rawLine)) {
        currentGroupId = makeId('grp');
        currentSection = rawLine.replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
        collectingPassage = true;
        if (hasImages) currentPassageImages.push(...para.images);
        formatNotes.add('Đã tách nhóm bài đọc / hướng dẫn mới');
        continue;
      }
      if (collectingPassage || currentSection) {
        if (rawLine) currentPassageLines.push(rawLine);
        if (hasImages) currentPassageImages.push(...para.images);
        continue;
      }
      if (hasImages) {
        pendingImages.push(...para.images);
      }
      continue;
    }

    // Attach image-only paragraph to the proper owner (option vs question vs ignore inside explanation)
    if (hasImages && !rawLine) {
      if (lastTarget === 'option' && currentQ.options.length > 0 && currentQ.options.length < 8) {
        const lastOpt = currentQ.options[currentQ.options.length - 1];
        if (!lastOpt.image) {
          lastOpt.image = para.images[0];
          if (para.images.length > 1) {
            appendImagesToQuestion(currentQ, para.images.slice(1));
          }
        } else {
          appendImagesToQuestion(currentQ, para.images);
        }
      } else if (lastTarget !== 'explanation') {
        appendImagesToQuestion(currentQ, para.images);
      }
      continue;
    }

    // 3. Check Explanation Header
    const expMatch = rawLine.match(explanationStartRegex);
    if (expMatch) {
      inExplanation = true;
      currentQ.explanation = expMatch[1] ? expMatch[1].trim() : '';
      lastTarget = 'explanation';
      continue;
    }

    // 4. Check Standalone "Đáp án:" header followed by the answer on the next line, OR inline "Đáp án: B"
    const applyAnswerValue = (valRaw: string): boolean => {
      const val = valRaw.replace(/\*{1,2}$/, '').trim();
      const tfMatches = Array.from(
        val.matchAll(/([abcd])\s*[:\-\)\s]\s*(Đ|D|S|Đúng|Sai|True|False|T|F)/gi)
      );

      if (tfMatches.length >= 2) {
        tfMatches.forEach((tm) => {
          const item = currentQ!.tfItems.find((it) => it.label === tm[1].toLowerCase());
          if (item) {
            item.correct = /^[đdt]/i.test(tm[2]);
          }
        });
        currentQ!.type = 'true_false';
        currentQ!.detectedBy = 'answer_key';
        return true;
      }

      if (currentQ!.options.length >= 2) {
        const multiLabels = parseMultiOptionLabels(val);
        if (multiLabels && multiLabels.length > 0) {
          const optSet = new Set(currentQ!.options.map((o) => o.label));
          const valid = multiLabels.filter((lbl) => optSet.has(lbl));
          if (valid.length >= 2) {
            const set = (correctSetByQ[currentQ!.id] ||= new Set());
            valid.forEach((lbl) => set.add(lbl));
            currentQ!.type = 'multi_mcq';
            currentQ!.correctOptions = valid;
            currentQ!.correctOption = null;
            currentQ!.detectedBy = 'answer_key';
            formatNotes.add('Đã nhận diện đáp án nhiều lựa chọn');
            return true;
          }
          if (valid.length === 1) {
            const set = (correctSetByQ[currentQ!.id] ||= new Set());
            set.add(valid[0]);
            currentQ!.correctOption = valid[0];
            currentQ!.detectedBy = 'answer_key';
            formatNotes.add('Đã nhận diện dòng "Đáp án:"');
            return true;
          }
        }
        const singleLetter = val.match(/^([A-H])(?:\s|\.|\)|$)/i);
        if (singleLetter) {
          const lbl = singleLetter[1].toUpperCase();
          const set = (correctSetByQ[currentQ!.id] ||= new Set());
          set.add(lbl);
          currentQ!.correctOption = lbl;
          currentQ!.detectedBy = 'answer_key';
          formatNotes.add('Đã nhận diện dòng "Đáp án:"');
          return true;
        }
      }

      if (currentQ!.options.length === 0 && currentQ!.tfItems.length === 0 && val.length > 0 && val.length <= 40) {
        currentQ!.type = 'short_answer';
        currentQ!.shortAnswer = val;
        currentQ!.detectedBy = 'answer_key';
        formatNotes.add('Đã nhận diện câu trả lời ngắn');
        return true;
      }
      return false;
    };

    if (awaitingInlineAnswer && !inExplanation) {
      awaitingInlineAnswer = false;
      if (applyAnswerValue(rawLine)) {
        continue;
      }
    }

    if (!inExplanation && standaloneAnswerHeaderRegex.test(rawLine)) {
      awaitingInlineAnswer = true;
      continue;
    }

    const ansMatch = rawLine.match(inlineAnswerRegex);
    if (ansMatch && rawLine.length <= 80 && !inExplanation) {
      if (applyAnswerValue(ansMatch[1] || ansMatch[2] || '')) {
        continue;
      }
    }

    if (inExplanation) {
      currentQ.explanation = currentQ.explanation ? `${currentQ.explanation}\n${rawLine}` : rawLine;
      continue;
    }

    // 5. Check True/False items ("a) ...", "b) ...", "*c) ...", including inline "a) ... b) ... c) ... d) ...")
    if (currentQ.options.length === 0 || currentSectionType === 'true_false') {
      const tfInline = splitInlineTfItems(para.text);
      if (tfInline.length > 0) {
        let addedAnyTf = false;
        for (const tfItem of tfInline) {
          let content = tfItem.content;
          let correct: boolean | null = tfItem.hasAsterisk ? true : null;

          const trailingTf = content.match(/\s*[\(\[]\s*(Đ|Đúng|True|S|Sai|False)\s*[\)\]]\s*$/i);
          if (trailingTf) {
            correct = /^[đt]/i.test(trailingTf[1]);
            content = content.slice(0, trailingTf.index).trim();
          } else {
            const style = detectStyleAtCharRange(
              para.runs,
              tfItem.startIdx,
              Math.min(tfItem.startIdx + 4, para.text.length)
            );
            if (style.underline || style.isRedOrAccent || style.highlighted) {
              correct = true;
              formatNotes.add('Đã nhận diện ý Đúng qua định dạng Word');
            }
          }

          if (TF_LABELS.includes(tfItem.label)) {
            currentQ.type = 'true_false';
            const existingIdx = currentQ.tfItems.findIndex((it) => it.label === tfItem.label);
            const nextObj: TrueFalseItem = { label: tfItem.label, text: content, correct };
            if (existingIdx >= 0) {
              currentQ.tfItems[existingIdx] = nextObj;
            } else {
              currentQ.tfItems.push(nextObj);
            }
            addedAnyTf = true;
          }
        }
        if (addedAnyTf) {
          if (hasImages) appendImagesToQuestion(currentQ, para.images);
          lastTarget = 'tf';
          lastPromptLineEndedWithColon = false;
          continue;
        }
      }
    }

    // 6. Check MCQ Options ("A. ...", "B. ...", "*C. ...", including glued inline options)
    const lastOptLabel =
      currentQ.options.length > 0
        ? currentQ.options[currentQ.options.length - 1].label
        : null;
    const expectedNextLabel = lastOptLabel
      ? OPTION_LABELS[OPTION_LABELS.indexOf(lastOptLabel) + 1]
      : undefined;

    const opts = splitInlineMcqOptions(para.text, { expectedNextLabel });
    if (opts.length > 0 && currentQ.tfItems.length === 0 && currentQ.type !== 'short_answer') {
      for (const opt of opts) {
        const existingIdx = currentQ.options.findIndex((o) => o.label === opt.label);
        const optionObj: ExamOption = {
          label: opt.label,
          text: opt.content,
          image: hasImages && opts.length === 1 ? para.images[0] : undefined,
        };
        if (existingIdx >= 0) {
          currentQ.options[existingIdx] = optionObj;
        } else {
          currentQ.options.push(optionObj);
        }

        if (opt.hasAsterisk) {
          (correctSetByQ[currentQ.id] ||= new Set()).add(opt.label);
          currentQ.correctOption = opt.label;
          if (!currentQ.detectedBy) currentQ.detectedBy = 'asterisk';
          formatNotes.add('Đã nhận diện đáp án đánh dấu *');
        } else {
          const markerStyle = detectStyleAtCharRange(para.runs, opt.startIdx, opt.markerEndIdx);
          const fullStyle = detectStyleAtCharRange(para.runs, opt.startIdx, opt.contentEndIdx);
          if (markerStyle.underline) {
            (correctSetByQ[currentQ.id] ||= new Set()).add(opt.label);
            currentQ.correctOption = opt.label;
            if (!currentQ.detectedBy) currentQ.detectedBy = 'underline';
            formatNotes.add('Đã nhận diện đáp án gạch chân trong Word');
          } else if (markerStyle.highlighted) {
            (correctSetByQ[currentQ.id] ||= new Set()).add(opt.label);
            currentQ.correctOption = opt.label;
            if (!currentQ.detectedBy) currentQ.detectedBy = 'highlight';
            formatNotes.add('Đã nhận diện đáp án tô nền (highlight)');
          } else if (markerStyle.isRedOrAccent) {
            (correctSetByQ[currentQ.id] ||= new Set()).add(opt.label);
            currentQ.correctOption = opt.label;
            if (!currentQ.detectedBy) currentQ.detectedBy = 'color';
            formatNotes.add('Đã nhận diện đáp án tô màu (đỏ/xanh)');
          } else if (markerStyle.bold && fullStyle.bold) {
            boldOptionTracker[currentQ.id]?.add(opt.label);
          }
        }
      }
      if (hasImages && opts.length > 1) {
        appendImagesToQuestion(currentQ, para.images);
      }
      lastTarget = 'option';
      lastPromptLineEndedWithColon = false;
      continue;
    }

    // 7. Continuation line
    if (lastTarget === 'option' && currentQ.options.length > 0) {
      const lastOpt = currentQ.options[currentQ.options.length - 1];
      lastOpt.text = `${lastOpt.text} ${rawLine}`.trim();
      if (hasImages) {
        if (!lastOpt.image) {
          lastOpt.image = para.images[0];
        } else {
          appendImagesToQuestion(currentQ, para.images);
        }
      }
    } else if (lastTarget === 'tf' && currentQ.tfItems.length > 0) {
      const lastTf = currentQ.tfItems[currentQ.tfItems.length - 1];
      lastTf.text = `${lastTf.text} ${rawLine}`.trim();
      if (hasImages) appendImagesToQuestion(currentQ, para.images);
    } else {
      currentQ.prompt = currentQ.prompt ? `${currentQ.prompt}\n${rawLine}` : rawLine;
      lastPromptLineEndedWithColon = /:\s*$/.test(rawLine);
      if (hasImages) {
        appendImagesToQuestion(currentQ, para.images);
      }
    }
  }

  if (currentQ) {
    finalizeQuestion(currentQ);
  }

  // Re-number sequentially for clean display while keeping unique IDs
  let detectedAnswerCount = 0;
  questions.forEach((q, idx) => {
    const hasKey =
      (q.type === 'mcq' && Boolean(q.correctOption)) ||
      (q.type === 'multi_mcq' && Boolean(q.correctOptions && q.correctOptions.length > 0)) ||
      (q.type === 'true_false' && q.tfItems.some((it) => it.correct !== null)) ||
      (q.type === 'short_answer' && Boolean(q.shortAnswer));

    if (hasKey) {
      detectedAnswerCount++;
    } else {
      warnings.push(`Câu ${q.number} chưa có đáp án đúng.`);
    }

    // Ensure MCQ / Multi-MCQ options and correct labels are sorted cleanly
    if ((q.type === 'mcq' || q.type === 'multi_mcq') && q.options.length > 0) {
      q.options.sort((a, b) => a.label.localeCompare(b.label));
    }
    if (q.type === 'multi_mcq' && q.correctOptions) {
      q.correctOptions = Array.from(new Set(q.correctOptions)).sort((a, b) => a.localeCompare(b));
    }

    // Ensure unique sequential global numbering when Roman numeral sections restart at Question 1
    const hasDuplicateNums = new Set(questions.map((item) => item.number)).size < questions.length;
    if (hasDuplicateNums || q.number !== idx + 1) {
      if (q.subNumber === undefined) q.subNumber = q.number;
      if (hasDuplicateNums) {
        q.number = idx + 1;
      }
    }
  });

  if (questions.length === 0) {
    warnings.push('Chưa tìm thấy câu hỏi hợp lệ. Hãy bắt đầu mỗi câu bằng "Câu 1:", "Câu 2:" hoặc "1.", "2.".');
  }

  return {
    questions,
    detectedAnswerCount,
    warnings,
    detectedFormatNotes: Array.from(formatNotes),
  };
}

export function parsePlainTextToQuestions(text: string): ParseResult {
  const lines = text.replace(/\r/g, '').split('\n');
  const paragraphs: ParsedParagraph[] = lines.map((line) => ({
    text: line,
    runs: [{ text: line, bold: false, underline: false, isRedOrAccent: false, highlighted: false }],
    images: [],
  }));
  return coreParseParagraphs(paragraphs, []);
}

export async function parseDocxToQuestions(file: File): Promise<ParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  try {
    const { paragraphs, imageCount, convertedVectorCount, skippedVectorCount } =
      await extractDocxParagraphs(arrayBuffer);
    const hints = ['Đã đọc định dạng gốc từ file Word (.docx)'];
    if (imageCount > 0) {
      hints.push(
        convertedVectorCount > 0
          ? `Đã trích xuất & tự động nén ${imageCount} ảnh (gồm ${convertedVectorCount} ảnh/công thức WMF/EMF đã tự chuyển sang ảnh hiển thị)`
          : `Đã trích xuất & tự động nén ${imageCount} ảnh minh họa`
      );
    }
    const result = coreParseParagraphs(paragraphs, hints);
    if (skippedVectorCount > 0) {
      result.warnings.unshift(
        `Có ${skippedVectorCount} ảnh vector (WMF/EMF) bị lỗi hoặc quá lớn nên không thể tự động chuyển đổi.`
      );
    }
    if (result.questions.length > 0) {
      return result;
    }
    // Fallback to mammoth raw text if custom OOXML layout yields nothing
    const raw = await mammoth.extractRawText({ arrayBuffer });
    return parsePlainTextToQuestions(raw.value);
  } catch (err) {
    // Graceful fallback via mammoth
    try {
      const raw = await mammoth.extractRawText({ arrayBuffer });
      const fallbackResult = parsePlainTextToQuestions(raw.value);
      fallbackResult.warnings.unshift(
        'Không đọc được màu/gạch chân XML, đã chuyển sang chế độ đọc văn bản thuần từ file Word.'
      );
      return fallbackResult;
    } catch {
      throw new Error(
        err instanceof Error
          ? `Không thể đọc file Word: ${err.message}`
          : 'Không thể đọc file Word. Hãy chắc chắn file có định dạng .docx hợp lệ.'
      );
    }
  }
}

export function createBlankQuestion(number: number, type: QuestionType = 'mcq'): ExamQuestion {
  return {
    id: makeId('q'),
    number,
    type,
    prompt: '',
    options:
      type === 'mcq' || type === 'multi_mcq'
        ? OPTION_LABELS.slice(0, 4).map((label) => ({ label, text: '' }))
        : [],
    correctOption: type === 'mcq' ? 'A' : null,
    correctOptions: type === 'multi_mcq' ? [] : undefined,
    tfItems:
      type === 'true_false'
        ? TF_LABELS.map((label) => ({ label, text: '', correct: true }))
        : [],
    shortAnswer: type === 'short_answer' ? '' : null,
    explanation: '',
    detectedBy: 'manual',
  };
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Shuffle exam questions while keeping questions sharing the same reading passage groupId together in order.
 */
export function shuffleQuestionGroups(questions: ExamQuestion[]): ExamQuestion[] {
  const groups: ExamQuestion[][] = [];
  const groupMap = new Map<string, ExamQuestion[]>();
  for (const q of questions) {
    if (q.groupId) {
      const existing = groupMap.get(q.groupId);
      if (existing) {
        existing.push(q);
      } else {
        const list = [q];
        groupMap.set(q.groupId, list);
        groups.push(list);
      }
    } else {
      groups.push([q]);
    }
  }
  return shuffleArray(groups).flat();
}

export function gradeExamAttempt(
  questions: ExamQuestion[],
  answers: Record<string, QuestionAnswerValue>,
  maxScore = 10
): {
  score: number;
  maxScore: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  details: GradedQuestionDetail[];
} {
  const total = questions.length || 1;
  const pointPerQuestion = maxScore / total;

  let totalEarned = 0;
  let correctCount = 0;
  let partialCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const details: GradedQuestionDetail[] = questions.map((q) => {
    const userAns = answers[q.id];

    if (q.type === 'mcq') {
      const val = userAns?.type === 'mcq' ? userAns.value : '';
      if (!val) {
        unansweredCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'unanswered',
          pointsEarned: 0,
          maxPoints: pointPerQuestion,
        };
      }
      if (q.correctOption && val === q.correctOption) {
        correctCount++;
        totalEarned += pointPerQuestion;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'correct',
          pointsEarned: pointPerQuestion,
          maxPoints: pointPerQuestion,
          userAnswer: userAns,
        };
      }
      wrongCount++;
      return {
        questionId: q.id,
        number: q.number,
        type: q.type,
        status: 'wrong',
        pointsEarned: 0,
        maxPoints: pointPerQuestion,
        userAnswer: userAns,
      };
    }

    if (q.type === 'multi_mcq') {
      const selected =
        userAns?.type === 'multi_mcq'
          ? Array.from(new Set(userAns.value.map((x) => x.toUpperCase()))).sort((a, b) =>
              a.localeCompare(b)
            )
          : [];
      if (selected.length === 0) {
        unansweredCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'unanswered',
          pointsEarned: 0,
          maxPoints: pointPerQuestion,
        };
      }
      const expected = Array.from(
        new Set((q.correctOptions || []).map((x) => x.toUpperCase()))
      ).sort((a, b) => a.localeCompare(b));
      if (expected.length === 0) {
        unansweredCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'unanswered',
          pointsEarned: 0,
          maxPoints: pointPerQuestion,
          userAnswer: { type: 'multi_mcq', value: selected },
        };
      }
      // Strict Azota grading: full points ONLY when all correct options are picked and zero wrong options
      const isExact =
        selected.length === expected.length && selected.every((lbl, i) => lbl === expected[i]);
      if (isExact) {
        correctCount++;
        totalEarned += pointPerQuestion;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'correct',
          pointsEarned: pointPerQuestion,
          maxPoints: pointPerQuestion,
          userAnswer: { type: 'multi_mcq', value: selected },
        };
      }
      wrongCount++;
      return {
        questionId: q.id,
        number: q.number,
        type: q.type,
        status: 'wrong',
        pointsEarned: 0,
        maxPoints: pointPerQuestion,
        userAnswer: { type: 'multi_mcq', value: selected },
      };
    }

    if (q.type === 'true_false') {
      const valMap = userAns?.type === 'true_false' ? userAns.value : {};
      const answeredCount = Object.keys(valMap).length;
      if (answeredCount === 0) {
        unansweredCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'unanswered',
          pointsEarned: 0,
          maxPoints: pointPerQuestion,
        };
      }

      const gradableItems = q.tfItems.filter((it) => it.correct !== null);
      if (gradableItems.length === 0) {
        unansweredCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'unanswered',
          pointsEarned: 0,
          maxPoints: pointPerQuestion,
          userAnswer: userAns,
        };
      }

      let rightSub = 0;
      for (const item of gradableItems) {
        if (valMap[item.label] === item.correct) {
          rightSub++;
        }
      }

      // GDPT 2018 scaling for 4-item True/False question: 1->10%, 2->25%, 3->50%, 4->100%
      let ratio = 0;
      if (gradableItems.length === 4) {
        ratio = rightSub === 4 ? 1 : rightSub === 3 ? 0.5 : rightSub === 2 ? 0.25 : rightSub === 1 ? 0.1 : 0;
      } else {
        ratio = rightSub / gradableItems.length;
      }

      const earned = pointPerQuestion * ratio;
      totalEarned += earned;
      if (rightSub === gradableItems.length) {
        correctCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'correct',
          pointsEarned: earned,
          maxPoints: pointPerQuestion,
          userAnswer: userAns,
        };
      }
      if (rightSub > 0) {
        partialCount++;
        return {
          questionId: q.id,
          number: q.number,
          type: q.type,
          status: 'partial',
          pointsEarned: earned,
          maxPoints: pointPerQuestion,
          userAnswer: userAns,
        };
      }
      wrongCount++;
      return {
        questionId: q.id,
        number: q.number,
        type: q.type,
        status: 'wrong',
        pointsEarned: 0,
        maxPoints: pointPerQuestion,
        userAnswer: userAns,
      };
    }

    // Short answer
    const textVal = userAns?.type === 'short_answer' ? userAns.value.trim() : '';
    if (!textVal) {
      unansweredCount++;
      return {
        questionId: q.id,
        number: q.number,
        type: q.type,
        status: 'unanswered',
        pointsEarned: 0,
        maxPoints: pointPerQuestion,
      };
    }
    const accepted = (q.shortAnswer || '')
      .split(/\||;/)
      .map((x) => normalizeShortAnswer(x))
      .filter(Boolean);
    const isRight = accepted.includes(normalizeShortAnswer(textVal));
    if (isRight) {
      correctCount++;
      totalEarned += pointPerQuestion;
      return {
        questionId: q.id,
        number: q.number,
        type: q.type,
        status: 'correct',
        pointsEarned: pointPerQuestion,
        maxPoints: pointPerQuestion,
        userAnswer: userAns,
      };
    }
    wrongCount++;
    return {
      questionId: q.id,
      number: q.number,
      type: q.type,
      status: 'wrong',
      pointsEarned: 0,
      maxPoints: pointPerQuestion,
      userAnswer: userAns,
    };
  });

  return {
    score: Math.round(totalEarned * 100) / 100,
    maxScore,
    correctCount,
    partialCount,
    wrongCount,
    unansweredCount,
    details,
  };
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatVietnameseDate(timestamp: number): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}
