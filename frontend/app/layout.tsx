import "@fontsource-variable/manrope/index.css";
import "highlight.js/styles/github-dark.css";
import "./style.css";
export const metadata = {
  title: "Relay — Codex CLI",
  description: "Локальный интерфейс Codex CLI",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}

