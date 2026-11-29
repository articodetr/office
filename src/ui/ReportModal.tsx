import { useEffect, useRef } from 'react';
import { LuDownload, LuRotateCcw, LuX } from 'react-icons/lu';
import { AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS } from '../data/departments';
import { restart } from '../sim/controller';
import { aiLabel, aiModel, store, useStore } from '../sim/store';
import type { Report } from '../sim/types';
import { openViewer } from './Archive';
import { fileUrl } from '../sim/serverBridge';
import { Avatar, SourceBadge, cx, fmtClock, useAnimatedNumber, usePresence } from './common';
import { ScenarioVisual } from './visuals';

export function ReportModal({ recording }: { recording?: boolean }) {
  const { report, open, model, ai } = useStore((s) => ({ report: s.report, open: s.ui.reportOpen, model: aiModel(s), ai: aiLabel(s) }));
  const { mounted, leaving } = usePresence(open && !!report, 260);
  const scroller = useRef<HTMLDivElement>(null);
  // In recording mode the report scrolls itself slowly so the whole result is captured on video.
  useEffect(() => {
    if (!recording || !mounted) return;
    const el = scroller.current;
    if (!el) return;
    let raf = 0, stopped = false, last = 0;
    const start = performance.now() + 2600;
    const stop = () => (stopped = true);
    el.addEventListener('wheel', stop, { passive: true });
    el.addEventListener('pointerdown', stop);
    const step = (now: number) => {
      if (stopped) return;
      if (now > start) {
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
        el.scrollTop += dt * 42;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return;
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('wheel', stop);
      el.removeEventListener('pointerdown', stop);
    };
  }, [recording, mounted, report?.title]);
  if (!mounted || !report) return null;
  return (
    <div className={cx(recording ? 'absolute' : 'fixed', '@container inset-0 z-50 grid place-items-center bg-[#03050c]/55 backdrop-blur-sm', recording ? 'p-[3cqmin]' : 'p-6', leaving ? 'opacity-0 transition-opacity duration-200' : 'animate-fade-in')} data-testid="report-modal">
      <div ref={scroller} className={cx('glass-strong scroll-thin flex max-h-full w-full flex-col overflow-y-auto rounded-[28px]', recording ? 'max-w-[min(1100px,94cqw)]' : 'max-w-[1080px]', !leaving && 'animate-fade-up')}>
        <Header report={report} model={model} ai={ai} />
        <div className="space-y-6 px-7 pb-7">
          <Stats report={report} />
          {report.visual && (
            <div className="rounded-3xl border border-white/8 bg-black/20 p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[13px] font-bold text-white">النتائج المرئية</div>
                <SourceBadge source={report.source} />
              </div>
              <ScenarioVisual id={report.visual} />
            </div>
          )}
          {report.highlights.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {report.highlights.map((h, i) => (
                <span key={h} className="chip px-3 py-1.5 text-[12px] text-white animate-pop" style={{ animationDelay: `${i * 80}ms` }}>
                  ✦ {h}
                </span>
              ))}
            </div>
          )}
          <div>
            <div className="mb-3 text-[13px] font-bold text-white">مخرجات الفريق</div>
            <div className="grid gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {report.sections.map((s, i) => {
                const D = s.dept ? DEPARTMENTS[s.dept] : null;
                return (
                  <div key={i} className="rounded-2xl border bg-white/[0.03] p-4 animate-fade-up" style={{ borderColor: (D?.color ?? '#ffffff') + '33', animationDelay: `${Math.min(i, 10) * 60}ms` }}>
                    <div className="flex items-center gap-2">
                      {s.agentId && <Avatar id={s.agentId} size={28} ring={false} />}
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-bold text-white">{s.title}</div>
                        {s.agentId && (
                          <div className="text-[10.5px]" style={{ color: D?.color }}>
                            {AGENT_BY_ID[s.agentId].name} — {D?.short}
                          </div>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-[12px] leading-6 text-slate-300">{s.body}</p>
                    {s.bullets && s.bullets.length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {s.bullets.map((b, k) => (
                          <li key={k} className="flex gap-1.5 text-[11.5px] leading-5 text-slate-400">
                            <span style={{ color: D?.color }}>•</span>
                            {b}
                          </li>
                        ))}
                      </ul>
                    )}
                    {s.content && (
                      <button className="btn mt-3 h-8 w-full rounded-lg text-[11.5px]" onClick={() => openViewer(s.title, s.content!, s.file, report.runId)} data-testid="view-full">
                        عرض المخرج كاملاً
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {report.links && report.links.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-violet-400/25 bg-violet-400/[0.06] p-3" data-testid="report-prs">
              <div className="text-[12px] font-bold text-violet-200">🐙 على GitHub</div>
              {report.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[12px] text-slate-200 hover:bg-white/[0.08] hover:text-white">
                  {l.agentId && <Avatar id={l.agentId} size={20} ring={false} />}
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {l.label}
                  </span>
                  <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold', l.state === 'merged' ? 'bg-emerald-400/15 text-emerald-300' : l.state === 'merge_failed' ? 'bg-red-400/15 text-red-300' : 'bg-amber-400/15 text-amber-200')}>
                    {l.state === 'merged' ? 'مدموج' : l.state === 'merge_failed' ? 'تعذر الدمج' : 'مفتوح'}
                  </span>
                </a>
              ))}
            </div>
          )}
          {report.runId && report.files && report.files.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-3">
              <span className="text-[12px] font-bold text-emerald-200">الملفات المحفوظة:</span>
              {report.files.map((f) => (
                <a key={f} href={fileUrl(report.runId!, f)} className="chip text-[11px] text-slate-200 hover:text-white" dir="ltr">
                  ⬇ {f}
                </a>
              ))}
            </div>
          )}
          {report.nextSteps.length > 0 && (
            <div className="rounded-2xl border border-white/8 bg-white/[0.02] p-4">
              <div className="mb-2 text-[13px] font-bold text-white">الخطوات التالية المقترحة</div>
              <ol className="space-y-1.5">
                {report.nextSteps.map((n, i) => (
                  <li key={i} className="flex gap-2 text-[12.5px] text-slate-300">
                    <span className="num grid h-5 w-5 shrink-0 place-items-center rounded-full bg-cyan-300/15 text-[10px] font-bold text-cyan-200">{i + 1}</span>
                    {n}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Header({ report, model, ai }: { report: Report; model: string; ai: string }) {
  return (
    <div className="sticky top-0 z-10 rounded-t-[28px] border-b border-white/8 bg-[#0b1022]/95 px-7 py-5 backdrop-blur-xl">
      <div className="flex items-start gap-4">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-cyan-300 to-violet-400 text-2xl shadow-[0_0_30px_rgba(34,211,238,.35)]">📊</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold tracking-wide text-cyan-300">التقرير النهائي</span>
            <SourceBadge source={report.source} />
          </div>
          <h2 className="mt-1 text-[22px] font-bold leading-tight text-white" data-testid="report-title">
            {report.title}
          </h2>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-7 text-slate-300">{report.summary}</p>
          <p className={cx('mt-2 rounded-lg px-2.5 py-1.5 text-[11px] leading-5', report.source === 'live' ? 'bg-emerald-400/10 text-emerald-200' : 'bg-amber-400/10 text-amber-200')} data-testid="report-disclaimer">
            {report.source === 'live'
              ? `مخرجات مولّدة فعلياً بواسطة نموذج ${ai} (${model}). راجعها قبل استخدامها في العمل.`
              : 'نتائج توضيحية من محاكاة معدة مسبقاً لأغراض العرض والتصوير، وليست أعمالاً منفذة فعلياً.'}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button className="btn h-9 w-9 rounded-xl p-0!" title="تنزيل / نسخ التقرير" aria-label="تنزيل التقرير" onClick={() => download(report, model)}>
            <LuDownload />
          </button>
          <button className="btn h-9 w-9 rounded-xl p-0!" title="إعادة التشغيل" aria-label="إعادة التشغيل" onClick={restart}>
            <LuRotateCcw />
          </button>
          <button className="btn h-9 w-9 rounded-xl p-0!" title="إغلاق" aria-label="إغلاق" onClick={() => store.ui({ reportOpen: false })} data-testid="report-close">
            <LuX />
          </button>
        </div>
      </div>
    </div>
  );
}

function Stats({ report }: { report: Report }) {
  const items = [
    ['مهام منجزة', report.stats.tasks, ''],
    ['وكلاء شاركوا', report.stats.agents, ''],
    ['رسائل وتسليمات', report.stats.messages, ''],
    ['قرارات معتمدة', report.stats.approvals, ''],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 pt-5 @2xl:grid-cols-5">
      {items.map(([l, v]) => (
        <Counter key={l} label={l} value={v} />
      ))}
      <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-center">
        <div className="num text-2xl font-bold text-white">{fmtClock(report.stats.seconds)}</div>
        <div className="text-[11px] text-slate-400">{report.source === 'live' ? 'مدة التنفيذ' : 'مدة التنفيذ (محاكاة)'}</div>
      </div>
    </div>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  const v = useAnimatedNumber(value);
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-center">
      <div className="num text-2xl font-bold text-gradient">{Math.round(v)}</div>
      <div className="text-[11px] text-slate-400">{label}</div>
    </div>
  );
}

function download(r: Report, model: string) {
  const lines = [
    `# ${r.title}`,
    '',
    r.source === 'live' ? `> مخرجات مولّدة بواسطة ${aiLabel(store.get())} (${model})` : '> نتائج توضيحية من محاكاة معدة مسبقاً — ليست أعمالاً منفذة فعلياً',
    '',
    r.summary,
    '',
    '## أبرز النقاط',
    ...r.highlights.map((h) => `- ${h}`),
    '',
    '## مخرجات الفريق',
    ...r.sections.flatMap((s) => [`### ${s.title}${s.agentId ? ` — ${AGENT_BY_ID[s.agentId].name}` : ''}`, s.body, ...(s.bullets ?? []).map((b) => `- ${b}`), '']),
    '## الخطوات التالية',
    ...r.nextSteps.map((n, i) => `${i + 1}. ${n}`),
  ];
  const text = lines.join('\n');
  // Embedded (sandboxed) previews cannot download files: copy the report instead.
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  if (framed) {
    navigator.clipboard?.writeText(text).then(
      () => flash('تم نسخ التقرير (Markdown) إلى الحافظة'),
      () => flash('تعذر النسخ في هذه الصفحة'),
    );
    return;
  }
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'articode-report.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function flash(msg: string) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.className = 'fixed left-1/2 top-6 z-[80] -translate-x-1/2 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-emerald-950 shadow-2xl animate-pop';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}
