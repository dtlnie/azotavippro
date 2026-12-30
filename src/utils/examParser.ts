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

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const TF_LABELS = ['a', 'b', 'c', 'd'];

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
async function extractDocxParagraphs(
  arrayBuffer: ArrayBuffer
): Promise<{ paragraphs: ParsedParagraph[]; imageCount: number; skippedVectorCount: number }> {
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
      const type = rel.getAttribute('Type') || '';
      const targetMode = rel.getAttribute('TargetMode') || '';
      if (id && target && type.toLowerCase().includes('image') && targetMode !== 'External') {
        relPathMap[id] = normalizeZipTargetPath(target);
      }
    }
  }

  // Lazy load & compress only images that are actually referenced in document.xml
  const relMap: Record<string, string> = {};
  let skippedVectorCount = 0;
  const totalUniqueRefs = Object.keys(relPathMap).length;
  const targetMaxWidth = totalUniqueRefs > 12 ? 680 : totalUniqueRefs > 6 ? 780 : 900;
  const targetQuality = totalUniqueRefs > 12 ? 0.66 : totalUniqueRefs > 6 ? 0.72 : 0.78;

  const resolveImage = async (rId: string): Promise<string | null> => {
    if (relMap[rId]) return relMap[rId];
    const normalizedPath = relPathMap[rId];
    if (!normalizedPath) return null;

    const ext = normalizedPath.split('.').pop()?.toLowerCase() || 'png';
    if (ext === 'wmf' || ext === 'emf') {
      skippedVectorCount++;
      return null;
    }

    const mediaFile = zip.file(normalizedPath);
    if (!mediaFile) return null;

    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'gif'
          ? 'image/gif'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'svg'
              ? 'image/svg+xml'
              : 'image/png';

    const base64 = await mediaFile.async('base64');
    // Guard against absurd raw binaries (>5MB) crashing canvas
    if (base64.length > 6_800_000) return null;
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

  const extractImagesFromElement = async (node: Element): Promise<string[]> => {
    const found: string[] = [];
    const seenIds = new Set<string>();

    const walkForImages = async (el: Element) => {
      // Skip mc:Fallback to prevent extracting the same drawing twice
      if (el.localName === 'Fallback' || el.localName === 'txbxContent') return;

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
        const rId = getAttrAnyNs(el, 'id') || getAttrAnyNs(el, 'relid');
        if (rId && !seenIds.has(rId)) {
          seenIds.add(rId);
          const dataUrl = await resolveImage(rId);
          if (dataUrl) found.push(dataUrl);
        }
        return;
      }

      for (const child of Array.from(el.children)) {
        await walkForImages(child);
      }
    };

    await walkForImages(node);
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
            appendText('    ', props);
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
        const choice = Array.from(el.children).find((c) => c.localName === 'Choice');
        if (choice) {
          await walkInlineNode(choice);
        } else {
          for (const child of Array.from(el.children)) {
            if (child.localName === 'Fallback') {
              for (const fc of Array.from(child.children)) {
                await walkInlineNode(fc);
              }
            }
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

            // Detect compact answer key table rows (no images inside)
            const rawCells = cells.map((tc) => normalizeWhitespace(tc.textContent || ''));
            const hasDrawingInRow =
              row.getElementsByTagNameNS('*', 'blip').length > 0 ||
              row.getElementsByTagNameNS('*', 'imagedata').length > 0;
            const hasAnswerKeyRow =
              !hasDrawingInRow &&
              rawCells.length >= 2 &&
              rawCells.every((c) => c.length <= 16) &&
              rawCells.some((c) => /^\d{1,3}[\.\)\-\s:]*[A-Da-d]?$/.test(c));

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

  return { paragraphs, imageCount, skippedVectorCount };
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
  answerMap: Record<number, { type: 'mcq' | 'tf' | 'short'; value: string }>;
  foundAnswerBlock: boolean;
} {
  const keyHeaderRegex =
    /^(?:\*{0,2})\s*(?:BẢNG\s+ĐÁP\s+ÁN|ĐÁP\s+ÁN\s*(?:VÀ\s*HƯỚNG\s*DẪN|CHI\s*TIẾT|THAM\s*KHẢO)?|HƯỚNG\s*DẪN\s*CHẤM|ANSWER\s*KEY|KEY)\s*(?::|\-|\.|–)?\s*(?:\*{0,2})$/i;

  let splitIndex = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = normalizeWhitespace(lines[i]);
    if (!line) continue;
    if (keyHeaderRegex.test(line)) {
      // Only treat as trailing answer key block if it's in the second half or after questions exist
      if (i > 0) {
        splitIndex = i;
        break;
      }
    }
  }

  const answerMap: Record<number, { type: 'mcq' | 'tf' | 'short'; value: string }> = {};
  if (splitIndex === -1) {
    return { bodyLines: lines, answerMap, foundAnswerBlock: false };
  }

  const keyLines = lines.slice(splitIndex + 1);
  const bodyLines = lines.slice(0, splitIndex);
  const joinedKey = keyLines.join('\n');

  // Pattern 1: compact MCQ keys like "1.A", "1. A", "1A", "Câu 1: A", "1 - B", "1) D"
  const mcqRegex = /(?:^|[\s,;|])(?:Câu|Bài|Question)?\s*(\d{1,3})\s*(?:[\.\)\-:\s]+)\s*([A-F])(?=$|[\s,;|])/gi;
  let m: RegExpExecArray | null;
  while ((m = mcqRegex.exec(joinedKey)) !== null) {
    const num = parseInt(m[1], 10);
    const letter = m[2].toUpperCase();
    if (!answerMap[num]) {
      answerMap[num] = { type: 'mcq', value: letter };
    }
  }

  // Pattern 2: super-compact pairs without separator: "1A 2B 3C"
  const compactRegex = /\b(\d{1,3})([A-F])\b/gi;
  while ((m = compactRegex.exec(joinedKey)) !== null) {
    const num = parseInt(m[1], 10);
    const letter = m[2].toUpperCase();
    if (!answerMap[num]) {
      answerMap[num] = { type: 'mcq', value: letter };
    }
  }

  // Pattern 3: table-style two rows where row 1 is numbers and row 2 is letters
  const cleanedKeyLines = keyLines.map((l) => normalizeWhitespace(l)).filter(Boolean);
  for (let i = 0; i < cleanedKeyLines.length - 1; i++) {
    const row1 = cleanedKeyLines[i].split(/\s+/);
    const row2 = cleanedKeyLines[i + 1].split(/\s+/);
    if (
      row1.length >= 2 &&
      row1.length === row2.length &&
      row1.every((t) => /^\d{1,3}\.?$/.test(t)) &&
      row2.every((t) => /^[A-F]$/i.test(t))
    ) {
      row1.forEach((nToken, idx) => {
        const num = parseInt(nToken.replace('.', ''), 10);
        answerMap[num] = { type: 'mcq', value: row2[idx].toUpperCase() };
      });
    }
  }

  // Pattern 4: GDPT 2018 True/False keys like "Câu 1: a-Đ, b-S, c-Đ, d-S" or "1. Đ S Đ S"
  for (const kl of cleanedKeyLines) {
    const tfLineMatch = kl.match(/^(?:Câu|Bài)?\s*(\d{1,3})\s*[:\.\-\)]\s*(.+)$/i);
    if (tfLineMatch) {
      const num = parseInt(tfLineMatch[1], 10);
      const rest = tfLineMatch[2].trim();
      const tfMatches = Array.from(rest.matchAll(/([abcd])\s*[:\-\)\s]\s*(Đ|D|S|Đúng|Sai|True|False|T|F)/gi));
      if (tfMatches.length >= 2) {
        const serialized = tfMatches
          .map((tm) => {
            const k = tm[1].toLowerCase();
            const v = /^[đdt]/i.test(tm[2]) ? 'T' : 'F';
            return `${k}:${v}`;
          })
          .join(',');
        answerMap[num] = { type: 'tf', value: serialized };
        continue;
      }

      // Check short answer numeric/text value when not just a single letter A-F
      if (!/^[A-F]$/i.test(rest) && !/\b\d+[A-F]\b/i.test(rest) && rest.length <= 24) {
        if (!answerMap[num]) {
          answerMap[num] = { type: 'short', value: rest };
        }
      }
    }
  }

  return { bodyLines, answerMap, foundAnswerBlock: Object.keys(answerMap).length > 0 };
}

/**
 * Split a line that contains multiple inline options (e.g. "A. 1    B. 2    C. 3    D. 4")
 */
function splitInlineMcqOptions(line: string): Array<{
  raw: string;
  label: string;
  content: string;
  hasAsterisk: boolean;
  startIdx: number;
  markerEndIdx: number;
  contentEndIdx: number;
}> {
  const regex = /(?:^|[\s\t]+)(\*)?([A-F])\s*([*])?\s*[\.\)\:](?=\s|$)/g;
  const matches: Array<{
    label: string;
    hasAsterisk: boolean;
    markerStart: number;
    markerEnd: number;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    const leadStar = m[1] === '*';
    const trailStar = m[3] === '*';
    const label = m[2];
    const matchStr = m[0];
    const leadingSpaces = matchStr.length - matchStr.trimStart().length;
    const markerStart = m.index + leadingSpaces;
    const markerEnd = m.index + matchStr.length;
    matches.push({
      label,
      hasAsterisk: leadStar || trailStar,
      markerStart,
      markerEnd,
    });
  }

  // Validate: if multiple options on one line, ensure they look sequential or start with A/B/C/D
  if (matches.length === 0) return [];
  if (matches.length > 1) {
    const labels = matches.map((x) => x.label);
    const hasDup = new Set(labels).size !== labels.length;
    const isIncreasing = matches.every((x, i) => i === 0 || x.label.charCodeAt(0) > matches[i - 1].label.charCodeAt(0));
    if (hasDup || !isIncreasing) {
      return [];
    }
  } else {
    // Single option must start at beginning of trimmed line
    if (matches[0].markerStart > 2) return [];
  }

  return matches.map((x, idx) => {
    const nextStart = idx < matches.length - 1 ? matches[idx + 1].markerStart : line.length;
    const content = line.slice(x.markerEnd, nextStart).trim();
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

  const sectionHeaderRegex = /^(?:\*{0,2})\s*(?:PHẦN|PART)\s+([IVX\d]+)[\.\:\s\-]*(.*)$/i;
  const questionStartRegex =
    /^(?:\*{0,2})\s*(?:Câu|Bài|Question|Q)\s*(\d{1,3})\s*(?:\([^)]{1,24}\))?\s*[\.\:\)\-]?\s*(.*)$/i;
  const numericStartRegex = /^(\d{1,3})\s*[\.\)]\s+(.+)$/;
  const tfStartRegex = /^(\*)?([a-d])\)\s*(.+)$/;
  const explanationStartRegex =
    /^(?:Lời\s*giải|Giải\s*thích|Hướng\s*dẫn(?:\s*giải)?|HDG?|Explanation)\s*[\:\.\-]\s*(.*)$/i;
  const inlineAnswerRegex =
    /^(?:Đáp\s*án|Đáp\s*số|Trả\s*lời|Kết\s*quả|Chọn|Answer|Key|ĐA)\s*[\:\-\.]?\s*(.+)$/i;

  let currentSection: string | undefined;
  let currentSectionType: QuestionType | null = null;
  let currentQ: ExamQuestion | null = null;
  let inExplanation = false;
  let lastTarget: 'prompt' | 'option' | 'tf' | 'explanation' = 'prompt';
  let pendingImages: string[] = [];

  // Track which options had bold formatting inside each question (only treat bold as key when *some* not *all* options are bold)
  const boldOptionTracker: Record<string, Set<string>> = {};

  const finalizeQuestion = (q: ExamQuestion) => {
    q.prompt = q.prompt.trim();
    if (q.explanation) q.explanation = q.explanation.trim();

    // Auto-detect question type if ambiguous
    if (q.tfItems.length >= 2 && q.options.length === 0) {
      q.type = 'true_false';
    } else if (q.options.length >= 2) {
      q.type = 'mcq';
    } else if (q.tfItems.length === 0 && q.options.length === 0) {
      q.type = 'short_answer';
    }

    // Apply bold-only detection if no stronger marker was found
    if (q.type === 'mcq' && !q.correctOption) {
      const boldSet = boldOptionTracker[q.id];
      if (boldSet && boldSet.size === 1) {
        const onlyBold = Array.from(boldSet)[0];
        if (q.options.some((o) => o.label === onlyBold)) {
          q.correctOption = onlyBold;
          q.detectedBy = 'bold';
          formatNotes.add('Đã nhận diện đáp án in đậm');
        }
      }
    }

    // Apply trailing answer key map if question still lacks key
    const mapped = answerMap[q.number];
    if (mapped) {
      if (q.type === 'mcq' && !q.correctOption && mapped.type === 'mcq') {
        if (q.options.some((o) => o.label === mapped.value)) {
          q.correctOption = mapped.value;
          q.detectedBy = 'answer_key';
        }
      } else if (q.type === 'true_false' && mapped.type === 'tf') {
        mapped.value.split(',').forEach((pair) => {
          const [k, v] = pair.split(':');
          const item = q.tfItems.find((it) => it.label === k);
          if (item && item.correct === null) {
            item.correct = v === 'T';
          }
        });
        if (!q.detectedBy) q.detectedBy = 'answer_key';
      } else if (q.type === 'short_answer' && !q.shortAnswer && mapped.type === 'short') {
        q.shortAnswer = mapped.value;
        q.detectedBy = 'answer_key';
      }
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

    // 1. Check Section Header
    const secMatch = rawLine.match(sectionHeaderRegex);
    if (secMatch) {
      if (currentQ) {
        finalizeQuestion(currentQ);
        currentQ = null;
      }
      pendingImages = [];
      currentSection = rawLine.replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
      const lower = currentSection.toLowerCase();
      if (lower.includes('đúng sai') || lower.includes('đúng/sai') || lower.includes('true/false')) {
        currentSectionType = 'true_false';
      } else if (lower.includes('trả lời ngắn') || lower.includes('điền') || lower.includes('short')) {
        currentSectionType = 'short_answer';
      } else if (lower.includes('trắc nghiệm') || lower.includes('nhiều lựa chọn') || lower.includes('phần i')) {
        currentSectionType = 'mcq';
      } else {
        currentSectionType = null;
      }
      inExplanation = false;
      continue;
    }

    // 2. Check Question Start ("Câu 1:", "Câu 1: [SAQ]", "Bài 2.", "1. ...")
    const qMatch = rawLine.match(questionStartRegex);
    const nMatch = !qMatch && !currentQ?.prompt ? rawLine.match(numericStartRegex) : null;
    const isStrongNumericStart =
      !qMatch &&
      numericStartRegex.test(rawLine) &&
      (() => {
        const m = rawLine.match(numericStartRegex);
        if (!m) return false;
        const num = parseInt(m[1], 10);
        const expected = currentQ ? currentQ.number + 1 : 1;
        return num === expected || (num === 1 && !currentQ) || (!currentQ && num <= 200);
      })();

    if (qMatch || nMatch || isStrongNumericStart) {
      const m = qMatch || rawLine.match(numericStartRegex)!;
      const num = parseInt(m[1], 10);
      const rawRest = (m[2] || '').replace(/^\*{1,2}/, '').trim();
      const { cleanPrompt: rest, forcedType } = stripK12Tags(rawRest);

      if (forcedType === 'short_answer') {
        formatNotes.add('Đã nhận diện thẻ [SAQ] câu trả lời ngắn kiểu K12Online');
      }

      if (currentQ) {
        finalizeQuestion(currentQ);
      }

      const id = makeId('q');
      boldOptionTracker[id] = new Set();
      currentQ = {
        id,
        number: num || questions.length + 1,
        section: currentSection,
        type: forcedType || currentSectionType || 'mcq',
        prompt: rest,
        options: [],
        correctOption: null,
        tfItems: [],
        shortAnswer: null,
        explanation: '',
        detectedBy: null,
      };
      if (pendingImages.length > 0) {
        appendImagesToQuestion(currentQ, pendingImages);
        pendingImages = [];
      }
      if (hasImages) {
        appendImagesToQuestion(currentQ, para.images);
      }
      inExplanation = false;
      lastTarget = 'prompt';

      // Check if options are inline right on the question line
      if (rest && forcedType !== 'short_answer') {
        const inlineOpts = splitInlineMcqOptions(rest);
        if (inlineOpts.length >= 2) {
          currentQ.prompt = rest.slice(0, inlineOpts[0].startIdx).trim();
          const offsetInPara = para.text.indexOf(rest);
          for (const opt of inlineOpts) {
            currentQ.options.push({ label: opt.label, text: opt.content });
            if (opt.hasAsterisk) {
              currentQ.correctOption = opt.label;
              currentQ.detectedBy = 'asterisk';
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
                currentQ.correctOption = opt.label;
                currentQ.detectedBy = 'underline';
                formatNotes.add('Đã nhận diện đáp án gạch chân trong Word');
              } else if (style.highlighted) {
                currentQ.correctOption = opt.label;
                currentQ.detectedBy = 'highlight';
                formatNotes.add('Đã nhận diện đáp án tô nền (highlight)');
              } else if (style.isRedOrAccent) {
                currentQ.correctOption = opt.label;
                currentQ.detectedBy = 'color';
                formatNotes.add('Đã nhận diện đáp án tô màu (đỏ/xanh)');
              } else if (contentStyle.bold && style.bold) {
                boldOptionTracker[id].add(opt.label);
              }
            }
          }
          lastTarget = 'option';
        }
      }
      continue;
    }

    // If an image appears immediately after a section header before Câu 1, keep it for the next question
    if (!currentQ) {
      if (hasImages && currentSection) {
        pendingImages.push(...para.images);
      }
      continue;
    }

    // Attach image-only paragraph to the proper owner (option vs question vs ignore inside explanation)
    if (hasImages && !rawLine) {
      if (lastTarget === 'option' && currentQ.options.length > 0 && currentQ.options.length < 4) {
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

    // 4. Check Inline Answer Line ("Đáp án: B", "Chọn C", "Đáp án: -125", "Đáp án: 3,5")
    const ansMatch = rawLine.match(inlineAnswerRegex);
    if (ansMatch && rawLine.length <= 80 && !inExplanation) {
      const val = ansMatch[1].trim();
      const singleLetter = val.match(/^([A-F])(?:\s|\.|\)|$)/i);
      const tfMatches = Array.from(val.matchAll(/([abcd])\s*[:\-\)\s]\s*(Đ|D|S|Đúng|Sai|True|False|T|F)/gi));

      if (tfMatches.length >= 2) {
        tfMatches.forEach((tm) => {
          const item = currentQ!.tfItems.find((it) => it.label === tm[1].toLowerCase());
          if (item) {
            item.correct = /^[đdt]/i.test(tm[2]);
          }
        });
        currentQ.type = 'true_false';
        currentQ.detectedBy = 'answer_key';
        continue;
      } else if (singleLetter && currentQ.options.length >= 2) {
        currentQ.correctOption = singleLetter[1].toUpperCase();
        currentQ.detectedBy = 'answer_key';
        formatNotes.add('Đã nhận diện dòng "Đáp án:"');
        continue;
      } else if (currentQ.options.length === 0 && currentQ.tfItems.length === 0 && val.length <= 40) {
        currentQ.type = 'short_answer';
        currentQ.shortAnswer = val;
        currentQ.detectedBy = 'answer_key';
        formatNotes.add('Đã nhận diện câu trả lời ngắn');
        continue;
      }
    }

    if (inExplanation) {
      currentQ.explanation = currentQ.explanation ? `${currentQ.explanation}\n${rawLine}` : rawLine;
      continue;
    }

    // 5. Check True/False items ("a) ...", "b) ...", "*c) ...")
    const tfMatch = rawLine.match(tfStartRegex);
    if (tfMatch && (currentQ.options.length === 0 || currentSectionType === 'true_false')) {
      const hasStar = tfMatch[1] === '*';
      const label = tfMatch[2].toLowerCase();
      let content = tfMatch[3].trim();
      let correct: boolean | null = hasStar ? true : null;

      // Support trailing marker: "a) Nội dung (Đ)" or "[Đúng]" or "(S)"
      const trailingTf = content.match(/\s*[\(\[]\s*(Đ|Đúng|True|S|Sai|False)\s*[\)\]]\s*$/i);
      if (trailingTf) {
        correct = /^[đt]/i.test(trailingTf[1]);
        content = content.slice(0, trailingTf.index).trim();
      } else {
        // Detect formatting in Word docx
        const style = detectStyleAtCharRange(para.runs, 0, Math.min(4, para.text.length));
        if (style.underline || style.isRedOrAccent || style.highlighted) {
          correct = true;
          formatNotes.add('Đã nhận diện ý Đúng qua định dạng Word');
        }
      }

      if (TF_LABELS.includes(label)) {
        currentQ.type = 'true_false';
        currentQ.tfItems.push({ label, text: content, correct });
        if (hasImages) {
          appendImagesToQuestion(currentQ, para.images);
        }
        lastTarget = 'tf';
        continue;
      }
    }

    // 6. Check MCQ Options ("A. ...", "B. ...", "*C. ...")
    const opts = splitInlineMcqOptions(para.text);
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
          currentQ.correctOption = opt.label;
          currentQ.detectedBy = 'asterisk';
          formatNotes.add('Đã nhận diện đáp án đánh dấu *');
        } else {
          const markerStyle = detectStyleAtCharRange(para.runs, opt.startIdx, opt.markerEndIdx);
          const fullStyle = detectStyleAtCharRange(para.runs, opt.startIdx, opt.contentEndIdx);
          if (markerStyle.underline) {
            currentQ.correctOption = opt.label;
            currentQ.detectedBy = 'underline';
            formatNotes.add('Đã nhận diện đáp án gạch chân trong Word');
          } else if (markerStyle.highlighted) {
            currentQ.correctOption = opt.label;
            currentQ.detectedBy = 'highlight';
            formatNotes.add('Đã nhận diện đáp án tô nền (highlight)');
          } else if (markerStyle.isRedOrAccent) {
            currentQ.correctOption = opt.label;
            currentQ.detectedBy = 'color';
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
      (q.type === 'true_false' && q.tfItems.some((it) => it.correct !== null)) ||
      (q.type === 'short_answer' && Boolean(q.shortAnswer));

    if (hasKey) {
      detectedAnswerCount++;
    } else {
      warnings.push(`Câu ${q.number} chưa có đáp án đúng.`);
    }

    // Ensure MCQ options are sorted cleanly
    if (q.type === 'mcq' && q.options.length > 0) {
      q.options.sort((a, b) => a.label.localeCompare(b.label));
    }

    // Fallback sequential index if original number was duplicated
    if (idx > 0 && questions[idx - 1].number === q.number) {
      q.number = idx + 1;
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
    const { paragraphs, imageCount, skippedVectorCount } = await extractDocxParagraphs(arrayBuffer);
    const hints = ['Đã đọc định dạng gốc từ file Word (.docx)'];
    if (imageCount > 0) {
      hints.push(`Đã trích xuất & tự động nén ${imageCount} ảnh minh họa`);
    }
    const result = coreParseParagraphs(paragraphs, hints);
    if (skippedVectorCount > 0) {
      result.warnings.unshift(
        `Có ${skippedVectorCount} ảnh vector kiểu cũ (WMF/EMF - thường là công thức MathType) không hiển thị trực tiếp trên trình duyệt. Bạn có thể chuyển chúng sang PNG hoặc gõ lại bằng văn bản.`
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
      type === 'mcq'
        ? OPTION_LABELS.slice(0, 4).map((label) => ({ label, text: '' }))
        : [],
    correctOption: type === 'mcq' ? 'A' : null,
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
