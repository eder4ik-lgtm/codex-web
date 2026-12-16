import { memo, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import highlight from "rehype-highlight";
import { Copy, Check, X } from "lucide-react";

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} fill="none" viewBox="0 0 36 36" aria-hidden>
      <g
        stroke="currentColor"
        strokeWidth="4.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 20 12 7h15L16 25H8" opacity=".56" />
        <path d="M10 30 21 12h10l-8 13h-7" />
      </g>
    </svg>
  );
}

export const Wave = memo(function Wave() {
  const paths = Array.from({ length: 42 }, (_, i) => {
    const t = i / 41,
      bend = Math.sin(t * Math.PI);
    return (
      <path
        key={i}
        stroke="url(#ink)"
        strokeWidth={i % 8 === 0 ? 1.2 : 0.78}
        opacity={0.35 + 0.5 * Math.sin(Math.PI * t)}
        d={`M0 95 C93 ${79 + t * 50} 119 ${30 + t * 80} ${210 + 25 * bend} ${93 + 34 * bend - 22 * t}
          S${305 + 40 * t} ${-67 + 284 * t} 398 ${80 - 37 * bend + 19 * t} S519 ${175 - 155 * t} 636 76`}
      />
    );
  });
  return (
    <svg className="wave" viewBox="0 0 636 175" fill="none" aria-hidden>
      <defs>
        <linearGradient id="ink">
          <stop stopColor="#52e8de" stopOpacity="0" />
          <stop offset=".23" stopColor="#26cfb3" />
          <stop offset=".47" stopColor="#9bffe3" />
          <stop offset=".68" stopColor="#44dcd8" />
          <stop offset=".84" stopColor="#439eee" stopOpacity=".73" />
          <stop offset="1" stopColor="#3979ce" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#2fffc5" stopOpacity=".14" />
          <stop offset="1" stopColor="#16d7c6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="314" cy="87" rx="283" ry="87" fill="url(#halo)" />
      {paths}
      {Array.from({ length: 95 }, (_, i) => (
        <circle
          key={i}
          cx={68 + ((i * i * 31 + 73 * i) % 497)}
          cy={18 + ((i * 239) % 126)}
          r={i % 9 === 1 ? 1.4 : 0.75}
          fill="#89f8ed"
          opacity={0.16 + (i % 6) / 10}
        />
      ))}
    </svg>
  );
});

function raw(node: any): string {
  return node?.value ?? (node?.children || []).map(raw).join("");
}

export function CopyText({
  text,
  label = false,
}: {
  text: string;
  label?: boolean;
}) {
  const [done, set] = useState(0);
  return (
    <button
      className="copy flex items-center gap-2"
      title="Копировать"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set(1);
        } catch {
          set(-1);
        }
        setTimeout(() => set(0), 1700);
      }}
    >
      {done === 1 ? (
        <Check size={15} />
      ) : done === -1 ? (
        <X size={15} />
      ) : (
        <Copy size={15} />
      )}
      {label &&
        (done === 1
          ? "Скопировано"
          : done === -1
            ? "Нет доступа"
            : "Копировать")}
    </button>
  );
}

export const Answer = memo(function Answer({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[gfm]}
        rehypePlugins={[highlight]}
        components={{
          a: ({ href, children }) =>
            href?.match(/^https?:\/\//i) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ children }) => (
            <div className="overflow-auto">
              <table>{children}</table>
            </div>
          ),
          pre: ({ node, children }) => {
            const lang = (
              node?.children[0] as any
            )?.properties?.className?.find((x: string) =>
              x.startsWith("language-"),
            );
            return (
              <div className="snippet">
                <div className="flex items-center justify-between">
                  <span>{lang?.slice(9) || "Код"}</span>
                  <CopyText label text={raw(node).replace(/\n$/, "")} />
                </div>
                <pre>{children}</pre>
              </div>
            );
          },
        }}
      >
        {text}
      </Markdown>
    </div>
  );
});
