// Small, safe Markdown renderer (no HTML injection): headings, lists, tables, code, quotes, bold/italic/code.
import type { ReactNode } from 'react';

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${key}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={k} className="font-bold text-white">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={k} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.9em] text-cyan-100" dir="ltr">{tok.slice(1, -1)}</code>);
    else out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let n = 0;
  const k = () => `b${n++}`;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={k()} dir="ltr" className="overflow-x-auto rounded-xl border border-white/10 bg-[#0a0f1f] p-3 text-start font-mono text-[12px] leading-5 text-slate-200">
          {code.join('\n')}
        </pre>,
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      const cls = lvl === 1 ? 'text-[18px]' : lvl === 2 ? 'text-[16px]' : 'text-[14px]';
      blocks.push(<div key={k()} className={`${cls} mt-3 font-bold text-white`}>{inline(h[2], `h${n}`)}</div>);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      blocks.push(
        <div key={k()} className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? 'bg-white/[0.06] font-bold text-white' : 'border-t border-white/8'}>
                  {r.map((c, ci) => (
                    <td key={ci} className="px-2 py-1.5 text-start align-top">
                      {inline(c, `t${ri}${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
      const L = ordered ? 'ol' : 'ul';
      blocks.push(
        <L key={k()} className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-1 ps-5 marker:text-slate-500`}>
          {items.map((it, ii) => (
            <li key={ii}>{inline(it, `l${n}${ii}`)}</li>
          ))}
        </L>,
      );
      continue;
    }
    if (line.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(
        <blockquote key={k()} className="border-s-2 border-cyan-300/50 ps-3 text-slate-300">
          {inline(q.join(' '), `q${n}`)}
        </blockquote>,
      );
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*•]|\d+[.)])\s|\s*\|)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={k()}>{inline(para.join(' '), `p${n}`)}</p>);
  }
  return <div className={`space-y-2.5 text-[13px] leading-7 text-slate-200 ${className}`}>{blocks}</div>;
}
