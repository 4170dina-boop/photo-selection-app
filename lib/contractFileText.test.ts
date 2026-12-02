import { describe, expect, it } from 'vitest';
import { contractFileKind, docxXmlToText, normalizeExtractedText } from './contractFileText';

describe('contractFileKind', () => {
  it('מזהה לפי סיומת', () => {
    expect(contractFileKind('חוזה.DOCX')).toBe('docx');
    expect(contractFileKind('contract.pdf')).toBe('pdf');
    expect(contractFileKind('a.txt')).toBe('text');
    expect(contractFileKind('old.doc')).toBe('doc');
    expect(contractFileKind('pic.jpg')).toBe('unsupported');
  });
});

describe('docxXmlToText', () => {
  it('פסקאות, טאבים, ירידות שורה ותווים מיוחדים', () => {
    const xml = `<?xml version="1.0"?><w:document><w:body>
      <w:p><w:r><w:t>הסכם</w:t></w:r><w:r><w:t xml:space="preserve"> צילום</w:t></w:r></w:p>
      <w:p/>
      <w:p><w:r><w:t>1.</w:t><w:tab/><w:t>מקדמה &amp; תשלום</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t>שורה</w:t><w:br/><w:t>שנייה</w:t></w:r></w:p>
    </w:body></w:document>`;
    expect(docxXmlToText(xml)).toBe('הסכם צילום\n\n1.\tמקדמה & תשלום\nשורה\nשנייה');
  });

  it('לא מבלבל בין <w:t> ל-<w:tab> או <w:tbl>', () => {
    const xml = '<w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>תא</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body>';
    expect(docxXmlToText(xml)).toBe('תא');
  });
});

describe('normalizeExtractedText', () => {
  it('מצמצם שורות ריקות ורווחים', () => {
    expect(normalizeExtractedText('  א \r\n\r\n\r\n\r\nב ג  ')).toBe('א\n\nב ג');
  });
});

describe('docxXmlToText - מקרי קצה', () => {
  it('פסקה ריקה עם מאפיינים לא מאחדת פסקאות', () => {
    const xml = '<w:body><w:p><w:r><w:t>סעיף 1</w:t></w:r></w:p><w:p w:rsidR="00A1"/><w:p><w:r><w:t>סעיף 2</w:t></w:r></w:p></w:body>';
    expect(docxXmlToText(xml)).toBe('סעיף 1\n\nסעיף 2');
  });

  it('תיבת טקסט בתוך פסקה לא מוחקת את המשך הפסקה', () => {
    const xml = '<w:body><w:p><w:r><w:t>לפני </w:t></w:r><w:r><w:txbxContent><w:p><w:r><w:t>בתיבה</w:t></w:r></w:p></w:txbxContent></w:r><w:r><w:t>אחרי</w:t></w:r></w:p></w:body>';
    const text = docxXmlToText(xml);
    expect(text).toContain('בתיבה');
    expect(text).toContain('לפני אחרי');
  });

  it('w:pPr ו-w:tab בתוך הגדרות טאבים לא נחשבים', () => {
    const xml = '<w:body><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>א</w:t><w:tab/><w:t>ב</w:t></w:r></w:p></w:body>';
    expect(docxXmlToText(xml)).toBe('א\tב');
  });
});
