/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    // pdfjs-dist (קריאת PDF בהעלאת חוזה, components/ContractFileImport.tsx)
    // מנסה לטעון את חבילת 'canvas' של Node, שלא קיימת ולא נחוצה בדפדפן.
    config.resolve.alias = { ...(config.resolve.alias || {}), canvas: false };
    return config;
  },
  async headers() {
    return [
      {
        // כותרות אבטחה לכל הדפים:
        // - frame-ancestors / X-Frame-Options: אתר אחר לא יכול להטמיע את האתר
        //   ב-iframe (clickjacking - לחיצה "בטעות" על מחיקה/שליחה בתוך מסגרת)
        // - nosniff: הדפדפן לא "מנחש" סוג קובץ אחר מזה שהשרת הצהיר
        // - Referrer-Policy: הכתובת המלאה (כולל token של חוזה / מזהה גלריה) לא
        //   נשלחת לאתרים חיצוניים כשלוחצים על קישור החוצה
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // ה-worker של pdf.js נטען כ-module worker - חייב סוג JavaScript
        source: '/pdf.worker.min.mjs',
        headers: [{ key: 'Content-Type', value: 'text/javascript; charset=utf-8' }],
      },
    ];
  },
};

module.exports = nextConfig;
