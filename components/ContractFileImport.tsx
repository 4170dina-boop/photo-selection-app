'use client';

import { useRef, useState } from 'react';
import { theme, outlineButtonStyle } from '@/lib/theme';
import {
  CONTRACT_FILE_ACCEPT,
  CONTRACT_FILE_MAX_BYTES,
  contractFileKind,
  docxXmlToText,
  normalizeExtractedText,
} from '@/lib/contractFileText';

// כפתור "העלאת קובץ" לנוסח החוזה: Word (.docx), PDF או טקסט. הטקסט נשלף
// בדפדפן (הקובץ עצמו לא נשלח לשרת ולא נשמר) ומוחזר ל-onText. נשמר רק הטקסט,
// לא העיצוב. ספריות הקריאה נטענות רק בלחיצה, כדי לא להכביד על הדף.

async function extractDocx(file: File): Promise<string> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('הקובץ לא נראה כמו מסמך Word תקין');
  return docxXmlToText(xml);
}

async function extractPdf(file: File): Promise<string> {
  // legacy build - תומך גם בדפדפנים ישנים יותר (בלי Promise.withResolvers וכו')
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // ה-worker מועתק ל-public/ מאותה גרסה בדיוק (pdfjs-dist נעול ב-package.json,
  // מקור: node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs)
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // הגנה נוספת מפני PDF זדוני (CVE-2024-4367): בלי יצירת קוד דינמי מתוך הקובץ
    isEvalSupported: false,
  }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let text = '';
    let lastY: number | null = null;
    for (const item of content.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>) {
      if (typeof item.str !== 'string') continue;
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !text.endsWith('\n')) text += '\n';
      text += item.str;
      if (item.hasEOL) text += '\n';
      if (y !== null) lastY = y;
    }
    pages.push(text);
  }
  return normalizeExtractedText(pages.join('\n\n'));
}

export default function ContractFileImport({ onText }: { onText: (text: string, fileName: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleFile(file: File) {
    setError('');
    const kind = contractFileKind(file.name, file.type);
    if (kind === 'doc') {
      setError('זה קובץ Word ישן (.doc). פתחי אותו בוורד ושמרי בשם כ-.docx, או העתיקי והדביקי את הטקסט.');
      return;
    }
    if (kind === 'unsupported') {
      setError('אפשר להעלות קובץ Word (.docx), PDF או טקסט (.txt).');
      return;
    }
    if (file.size > CONTRACT_FILE_MAX_BYTES) {
      setError('הקובץ גדול מדי (עד 15MB).');
      return;
    }

    setBusy(true);
    try {
      const text = kind === 'docx' ? await extractDocx(file) : kind === 'pdf' ? await extractPdf(file) : normalizeExtractedText(await file.text());
      if (!text) {
        setError(
          kind === 'pdf'
            ? 'לא נמצא טקסט בקובץ. כנראה זה PDF סרוק (תמונה) - צריך קובץ Word או PDF עם טקסט אמיתי.'
            : 'לא נמצא טקסט בקובץ.'
        );
        return;
      }
      onText(text, file.name);
    } catch (err) {
      console.error('[contract import]', err);
      setError('לא הצלחנו לקרוא את הקובץ. אפשר לפתוח אותו, להעתיק את הטקסט ולהדביק.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
      <div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          style={{ ...outlineButtonStyle, padding: '0.35rem 0.8rem', fontSize: 13, opacity: busy ? 0.6 : 1 }}
        >
          {busy ? 'קוראת את הקובץ...' : '📄 העלאת קובץ (Word / PDF)'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={CONTRACT_FILE_ACCEPT}
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
      </div>
      {error && <span style={{ color: theme.errorText, fontSize: 12 }}>{error}</span>}
    </div>
  );
}
