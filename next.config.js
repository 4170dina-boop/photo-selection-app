/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    // pdfjs-dist (קריאת PDF בהעלאת חוזה, components/ContractFileImport.tsx)
    // מנסה לטעון את חבילת 'canvas' של Node, שלא קיימת ולא נחוצה בדפדפן.
    config.resolve.alias = { ...(config.resolve.alias || {}), canvas: false };
    return config;
  },
};

module.exports = nextConfig;
