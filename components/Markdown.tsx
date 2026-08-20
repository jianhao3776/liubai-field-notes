import { Fragment, type ReactNode } from "react";

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function Markdown({ content }: { content: string }) {
  const blocks = content.trim().split(/\n\s*\n/g);
  return (
    <div className="article-prose">
      {blocks.map((block, index) => {
        const value = block.trim();
        if (!value) return null;
        if (value.startsWith("```")) {
          const code = value.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return <pre key={index}><code>{code}</code></pre>;
        }
        if (value.startsWith("### ")) return <h3 key={index}>{inline(value.slice(4))}</h3>;
        if (value.startsWith("## ")) return <h2 key={index}>{inline(value.slice(3))}</h2>;
        if (value.split("\n").every((line) => line.startsWith("- "))) {
          return (
            <ul key={index}>
              {value.split("\n").map((line, itemIndex) => <li key={itemIndex}>{inline(line.slice(2))}</li>)}
            </ul>
          );
        }
        if (value.split("\n").every((line) => /^\d+\.\s/.test(line))) {
          return (
            <ol key={index}>
              {value.split("\n").map((line, itemIndex) => <li key={itemIndex}>{inline(line.replace(/^\d+\.\s/, ""))}</li>)}
            </ol>
          );
        }
        if (value.startsWith("> ")) {
          return <blockquote key={index}>{inline(value.split("\n").map((line) => line.replace(/^>\s?/, "")).join(" "))}</blockquote>;
        }
        return <p key={index}>{inline(value.replace(/\n/g, " "))}</p>;
      })}
    </div>
  );
}
