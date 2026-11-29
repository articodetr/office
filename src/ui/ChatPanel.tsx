import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { LuSend, LuSparkles, LuSquare } from 'react-icons/lu';
import { cancelRun, sendCommand, startScenario } from '../sim/controller';
import { SCENARIOS } from '../sim/scenarios';
import { aiLabel, useStore } from '../sim/store';
import { Avatar, StatusPill, cx } from './common';

export function ChatPanel() {
  const { chat, typing, eaTyping, mode, status, runState, liveBusy, serverOn, serverRun, ai } = useStore((s) => ({
    ai: aiLabel(s),
    serverOn: s.server.status === 'online',
    serverRun: s.server.runId,
    chat: s.chat,
    typing: s.typing,
    eaTyping: s.eaTyping,
    mode: s.mode,
    status: s.agents.nour.status,
    runState: s.runState,
    liveBusy: s.liveBusy,
  }));
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [chat.length, eaTyping, typing.length > 0]);

  const submit = () => {
    if (!text.trim()) return;
    sendCommand(text);
    setText('');
  };
  const scripted = typing.length > 0;

  return (
    <aside className="glass fixed bottom-[104px] start-4 top-[92px] z-20 flex w-[372px] flex-col overflow-hidden rounded-2xl animate-slide-start" data-testid="chat-panel">
      <div className="flex items-center gap-3 border-b border-white/8 px-4 py-3">
        <Avatar id="nour" size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">نور</span>
            <span className="text-[11px] text-slate-400">المساعدة التنفيذية</span>
          </div>
          <div className="mt-0.5">
            <StatusPill status={status} gender="f" small />
          </div>
        </div>
        <span className={cx('chip', mode === 'live' ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/40 bg-amber-400/10 text-amber-300')}>{mode === 'live' ? 'ذكاء حي' : 'محاكاة'}</span>
      </div>

      <div ref={listRef} className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 py-4" data-testid="chat-list">
        {chat.map((m) =>
          m.role === 'system' ? (
            <div key={m.id} className="mx-auto max-w-[92%] rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-center text-[11.5px] leading-relaxed text-slate-400 animate-fade-in">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={cx('flex items-end gap-2 animate-fade-up', m.role === 'ceo' ? 'flex-row-reverse' : '')}>
              <Avatar id={m.role === 'ceo' ? 'ceo' : 'nour'} size={26} ring={false} />
              <div
                className={cx(
                  'max-w-[80%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow',
                  m.role === 'ceo' ? 'rounded-bl-md bg-gradient-to-br from-cyan-400 to-indigo-400 font-semibold text-slate-950' : 'rounded-br-md border border-white/10 bg-white/[0.06] text-slate-100',
                )}
              >
                {m.channel === 'whatsapp' && <div className="mb-1 text-[10px] font-bold text-emerald-900/80">📱 عبر واتساب</div>}
                {m.channel === 'github' && <div className="mb-1 text-[10px] font-bold text-slate-900/80" data-testid="chat-github">🐙 من GitHub</div>}
                {m.text}
                {m.role === 'ea' && m.source === 'live' && <div className="mt-1 text-[10px] font-semibold text-emerald-300">● رد حقيقي من {ai}</div>}
              </div>
            </div>
          ),
        )}
        {(eaTyping || liveBusy) && (
          <div className="flex items-end gap-2 animate-fade-in">
            <Avatar id="nour" size={26} ring={false} />
            <div className="flex items-center gap-1 rounded-2xl rounded-br-md border border-white/10 bg-white/[0.06] px-3.5 py-3 text-slate-300">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
              {liveBusy && <span className="ms-2 text-[11px] text-emerald-300">يتصل بـ {ai}…</span>}
            </div>
          </div>
        )}
      </div>

      {runState === 'idle' && mode === 'demo' && (
        <div className="border-t border-white/8 px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <LuSparkles /> سيناريوهات جاهزة للتصوير
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SCENARIOS.map((s) => (
              <button key={s.id} onClick={() => startScenario(s.id)} className="group rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-start transition hover:border-white/25 hover:bg-white/[0.07]" data-testid={`chat-scenario-${s.id}`}>
                <div className="text-base">{s.icon}</div>
                <div className="mt-1 text-[12px] font-bold text-white">{s.title}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-white/8 p-3">
        <div className={cx('flex items-end gap-2 rounded-2xl border bg-black/30 p-2 transition', scripted ? 'border-cyan-300/50 shadow-[0_0_20px_rgba(34,211,238,.2)]' : 'border-white/10 focus-within:border-cyan-300/40')}>
          {scripted ? (
            <div className="min-h-[40px] flex-1 px-2 py-1.5 text-[13px] leading-relaxed text-white">
              {typing}
              <span className="caret" />
            </div>
          ) : (
            <textarea
              value={text}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
              onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
                e.stopPropagation();
              }}
              rows={2}
              placeholder={mode === 'live' ? (serverOn ? 'اكتب مهمة حقيقية… (تُنفذ على الخادم وتصلك تحديثاتها)' : `اكتب أمراً حقيقياً لنور… (يُرسل إلى ${ai})`) : 'اكتب أمراً للمساعدة التنفيذية…'}
              className="scroll-thin max-h-28 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] leading-relaxed text-white placeholder:text-slate-500 focus:outline-none"
              data-testid="chat-input"
            />
          )}
          <button onClick={submit} disabled={scripted} className="btn btn-primary h-10 w-10 shrink-0 rounded-xl p-0!" aria-label="إرسال" data-testid="chat-send">
            <LuSend className="-scale-x-100 text-lg" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center gap-2 px-1 text-[10.5px] text-slate-500">
          <span className="flex-1">{mode === 'live' ? (serverOn ? 'وضع الذكاء الحي عبر الخادم: مهام حقيقية ومخرجات محفوظة.' : `وضع الذكاء الحي: النتائج حقيقية من ${ai}.`) : 'وضع العرض: محاكاة محلية معدة مسبقاً — النتائج توضيحية.'}</span>
          {serverRun && runState === 'running' && (
            <button onClick={cancelRun} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold text-red-300 hover:bg-red-500/10" data-testid="cancel-run">
              <LuSquare /> إيقاف المهمة
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
