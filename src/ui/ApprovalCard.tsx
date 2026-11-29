import { useEffect, useState } from 'react';
import { AGENT_BY_ID } from '../data/agents';
import { resolveApproval } from '../sim/controller';
import { useStore } from '../sim/store';
import { Avatar, cx } from './common';

export function ApprovalCard({ recording }: { recording?: boolean }) {
  const { ap, autoApprove, simTime } = useStore((s) => {
    const ap = s.approvals.find((a) => a.status === 'pending') ?? null;
    return { ap, autoApprove: s.ui.autoApprove, simTime: ap ? Math.floor((s.simTime - ap.createdAt) * 4) / 4 : 0 };
  });
  const [flash, setFlash] = useState<'approved' | 'rejected' | null>(null);
  const [lastTitle, setLastTitle] = useState('');
  useEffect(() => {
    if (ap) setLastTitle(ap.title);
  }, [ap?.id]);

  const decide = (d: 'approved' | 'rejected') => {
    if (!ap) return;
    setFlash(d);
    resolveApproval(ap.id, d);
    setTimeout(() => setFlash(null), 1400);
  };

  if (!ap && !flash) return null;
  if (!ap && flash)
    return (
      <div className={cx(recording ? 'absolute bottom-[16cqmin]' : 'fixed bottom-28', 'inset-x-0 z-40 flex justify-center')}>
        <div className={cx('rounded-2xl px-5 py-3 text-sm font-bold shadow-2xl animate-pop', flash === 'approved' ? 'bg-emerald-400 text-emerald-950' : 'bg-red-400 text-red-950')}>
          {flash === 'approved' ? '✅ تم الاعتماد: ' : '✋ تم الرفض: '}
          {lastTitle}
        </div>
      </div>
    );
  const by = AGENT_BY_ID[ap!.requestedBy];
  const left = Math.max(0, 4 - simTime);
  return (
    <div className={cx(recording ? 'absolute bottom-[15cqmin]' : 'fixed bottom-28', 'pointer-events-none inset-x-0 z-40 flex justify-center px-4')} data-testid="approval-card">
      <div className="glass-strong pointer-events-auto w-full max-w-[520px] rounded-3xl border-amber-300/40 p-5" style={{ animation: 'var(--animate-pop), var(--animate-glow)' }}>
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-400/20 text-xl">🔔</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-bold text-amber-300">
              طلب موافقة من المدير التنفيذي
              {ap!.source === 'demo' ? <span className="chip border-amber-300/30 py-0 text-[9.5px] text-amber-200">محاكاة</span> : <span className="chip border-emerald-300/30 py-0 text-[9.5px] text-emerald-200">حقيقي</span>}
            </div>
            <div className="mt-1 text-[16px] font-bold leading-snug text-white">{ap!.title}</div>
            <div className="mt-1.5 text-[12.5px] leading-6 text-slate-300">{ap!.details}</div>
            <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
              <Avatar id={by.id} size={20} ring={false} /> مقدّم الطلب: {by.name} — {by.title}
            </div>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={() => decide('approved')} className="btn flex-1 rounded-xl border-transparent bg-emerald-400 py-2.5 text-[14px] text-emerald-950 hover:bg-emerald-300" data-testid="approve">
            ✓ اعتماد {autoApprove && <span className="num text-[11px] opacity-70">({Math.ceil(left)})</span>}
          </button>
          <button onClick={() => decide('rejected')} className="btn rounded-xl px-5 py-2.5 text-[14px]" data-testid="reject">
            رفض
          </button>
        </div>
      </div>
    </div>
  );
}
