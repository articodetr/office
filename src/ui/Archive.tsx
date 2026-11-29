import { useEffect, useState, type MouseEvent } from 'react';
import { LuCopy, LuDownload, LuPlay, LuX } from 'react-icons/lu';
import { AGENT_BY_ID } from '../data/agents';
import { api, fileUrl, listServerRuns, replayRun, type RunSummary } from '../sim/serverBridge';
import { store, useStore } from '../sim/store';
import type { Report } from '../sim/types';
import { cx, usePresence } from './common';
import { Markdown } from './Markdown';

const STATUS: Record<string, [string, string]> = {
  planning: ['تحليل', '#fbbf24'],
  running: ['قيد التنفيذ', '#22d3ee'],
  awaiting_approval: ['بانتظار الموافقة', '#f97316'],
  summarizing: ['كتابة التقرير', '#a78bfa'],
  completed: ['مكتملة', '#34d399'],
  failed: ['متعثرة', '#f87171'],
  cancelled: ['ملغاة', '#94a3b8'],
};

/** Opens the report of a stored server run in the report modal. */
export async function openRunReport(id: string) {
  const run = await api<any>(`/api/runs/${id}`);
  if (!run.report) return;
  const report: Report = {
    ...run.report,
    scenarioId: null,
    source: 'live',
    runId: run.id,
    files: run.files,
    sections: run.tasks
      .filter((t: any) => t.output)
      .map((t: any) => ({ title: t.output.title, agentId: t.assignee, dept: t.dept, body: t.output.summary, bullets: t.output.bullets, content: t.output.content, file: t.file })),
    stats: {
      tasks: run.tasks.length,
      agents: new Set(run.tasks.map((t: any) => t.assignee)).size,
      messages: run.events.length,
      seconds: Math.round((run.updatedAt - run.createdAt) / 1000),
      approvals: run.approval ? 1 : 0,
    },
  };
  store.set((s) => ({ report, ui: { ...s.ui, reportOpen: true, archiveOpen: false } }));
}

export function ArchiveModal() {
  const open = useStore((s) => s.ui.archiveOpen);
  const { mounted, leaving } = usePresence(open, 220);
  if (!mounted) return null;
  return <ArchiveInner leaving={leaving} />;
}

function ArchiveInner({ leaving }: { leaving: boolean }) {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [err, setErr] = useState('');
  const close = () => store.ui({ archiveOpen: false });
  useEffect(() => {
    listServerRuns().then(setRuns, (e) => setErr(e.message));
  }, []);
  return (
    <div className={cx('fixed inset-0 z-[60] grid place-items-center bg-black/55 p-4 backdrop-blur-sm', leaving ? 'opacity-0 transition-opacity duration-200' : 'animate-fade-in')} onClick={close} data-testid="archive-modal">
      <div className="glass-strong scroll-thin max-h-[88vh] w-full max-w-[860px] overflow-y-auto rounded-3xl p-6 animate-fade-up" onClick={(e: MouseEvent) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">سجل المهام الحقيقية</h2>
          <button className="btn h-8 w-8 rounded-full p-0!" onClick={close} aria-label="إغلاق">
            <LuX />
          </button>
        </div>
        <p className="mb-4 text-[12px] text-slate-400">كل مهمة نفّذها الوكلاء فعلياً عبر الخادم، مع ملفات المخرجات. يمكنك إعادة عرض أي مهمة في المكتب للتصوير دون استدعاء جديد للذكاء الاصطناعي.</p>
        {err && <div className="rounded-xl bg-red-500/10 p-3 text-[12px] text-red-200">{err}</div>}
        {!runs && !err && <div className="py-10 text-center text-[12px] text-slate-500">جارٍ التحميل…</div>}
        {runs && runs.length === 0 && <div className="py-10 text-center text-[12px] text-slate-500">لا توجد مهام بعد. أرسل مهمة من المحادثة أو من واتساب.</div>}
        <div className="space-y-2">
          {runs?.map((r) => {
            const [label, color] = STATUS[r.status] ?? [r.status, '#94a3b8'];
            return (
              <div key={r.id} className="rounded-2xl border border-white/8 bg-white/[0.03] p-3.5" data-testid="archive-run">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-lg" title={r.source === 'whatsapp' ? 'من واتساب' : r.source === 'github' ? 'من GitHub' : 'من لوحة المكتب'}>
                    {r.source === 'whatsapp' ? '📱' : r.source === 'github' ? '🐙' : '💻'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold leading-snug text-white">{r.title ?? r.command}</div>
                    {r.title && <div className="mt-0.5 line-clamp-2 text-[11.5px] text-slate-400">«{r.command}»</div>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="rounded-full px-2 py-0.5 font-bold" style={{ color, background: color + '1f' }}>
                        {label}
                      </span>
                      <span className="num">
                        {r.done}/{r.tasks} مهام
                      </span>
                      {!!r.prs && <span className="num">🔀 {r.prs} PR</span>}
                      {r.origin && (
                        <a href={r.origin.url} target="_blank" rel="noreferrer" className="num hover:text-white" dir="ltr">
                          {r.origin.repo}#{r.origin.number}
                        </a>
                      )}
                      <span className="num">{new Date(r.createdAt).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      className="btn h-8 rounded-lg px-2.5 text-[11.5px]"
                      onClick={() => {
                        store.ui({ archiveOpen: false });
                        replayRun(r.id);
                      }}
                      data-testid="archive-replay"
                    >
                      <LuPlay className="-scale-x-100" /> عرض في المكتب
                    </button>
                    {r.status === 'completed' && (
                      <button className="btn h-8 rounded-lg px-2.5 text-[11.5px]" onClick={() => openRunReport(r.id)}>
                        التقرير
                      </button>
                    )}
                  </div>
                </div>
                {r.files.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/6 pt-2.5">
                    {r.files.map((f) => (
                      <a key={f} href={fileUrl(r.id, f)} className="chip text-[10.5px] text-slate-300 hover:text-white" dir="ltr">
                        <LuDownload /> {f}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Full deliverable viewer (Markdown). */
export function ViewerModal() {
  const viewer = useStore((s) => s.ui.viewer);
  const { mounted, leaving } = usePresence(!!viewer, 200);
  const [copied, setCopied] = useState(false);
  const [last, setLast] = useState(viewer);
  useEffect(() => {
    if (viewer) setLast(viewer);
  }, [viewer]);
  if (!mounted || !last) return null;
  const close = () => store.ui({ viewer: null });
  return (
    <div className={cx('fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm', leaving ? 'opacity-0 transition-opacity duration-200' : 'animate-fade-in')} onClick={close} data-testid="viewer-modal">
      <div className="glass-strong flex max-h-[90vh] w-full max-w-[820px] flex-col overflow-hidden rounded-3xl animate-fade-up" onClick={(e: MouseEvent) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-white/8 px-5 py-3.5">
          <div className="min-w-0 flex-1 truncate text-[15px] font-bold text-white">{last.title}</div>
          <button
            className="btn h-8 rounded-lg px-2.5 text-[11.5px]"
            onClick={() => {
              navigator.clipboard?.writeText(last.content).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            <LuCopy /> {copied ? 'تم النسخ' : 'نسخ'}
          </button>
          {last.file && last.runId && (
            <a className="btn h-8 rounded-lg px-2.5 text-[11.5px]" href={fileUrl(last.runId, last.file)}>
              <LuDownload /> تنزيل
            </a>
          )}
          <button className="btn h-8 w-8 rounded-full p-0!" onClick={close} aria-label="إغلاق">
            <LuX />
          </button>
        </div>
        <div className="scroll-thin overflow-y-auto px-6 py-5" data-testid="viewer-content">
          <Markdown text={last.content} />
        </div>
      </div>
    </div>
  );
}

export function openViewer(title: string, content: string, file?: string, runId?: string) {
  store.ui({ viewer: { title, content, file, runId } });
}

export const agentNameOf = (id: string) => AGENT_BY_ID[id]?.name ?? id;
