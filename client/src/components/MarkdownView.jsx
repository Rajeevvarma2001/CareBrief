import { marked } from "marked";

export default function MarkdownView({ content }) {
  return (
    <div
      className="markdown"
      dangerouslySetInnerHTML={{ __html: marked.parse(content || "") }}
    />
  );
}
