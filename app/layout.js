import './globals.css';

export const metadata = {
  title: 'AI 会议',
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
