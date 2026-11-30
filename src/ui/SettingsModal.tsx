import { useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { LuKeyRound, LuServer, LuX } from 'react-icons/lu';
import { connectServer } from '../sim/serverBridge';
import { testConnection } from '../sim/live';
import { SCENE, setScene } from '../sim/scene';
import { saveLive, saveServer, store, useStore } from '../sim/store';
import { cx, usePresence } from './common';

export function SettingsModal() {
  const open = useStore((s) => s.ui.settingsOpen);
  const { mounted, leaving } = usePresence(open, 220);
  if (!mounted) return null;
  return <Inner leaving={leaving} />;
}

function Toggle({ on, onChange, label, hint, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/8 bg-white/[0.03] p-3">
      <span>
        <span className="block text-[13px] font-semibold text-white">{label}</span>
        {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
      </span>
      <button type="button" onClick={() => onChange(!on)} className={cx('relative h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-cyan-400' : 'bg-white/15')} data-testid={testId} aria-pressed={on}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'start-[22px]' : 'start-0.5')} />
      </button>
    </label>
  );
}

function Inner({ leaving }: { leaving: boolean }) {
  const { live, ui } = useStore((s) => ({ live: s.live, ui: s.ui }));
  const [key, setKey] = useState(live.apiKey);
  const [model, setModel] = useState(live.model);
  const [baseUrl, setBaseUrl] = useState(live.baseUrl);
  const [remember, setRemember] = useState(live.remember);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; msg?: string }>({ state: 'idle' });

  const save = () => {
    const cfg = { apiKey: key.trim(), model: model.trim() || 'gpt-4o-mini', baseUrl: baseUrl.trim() || 'https://api.openai.com/v1', remember };
    store.set({ live: cfg });
    saveLive(cfg);
    return cfg;
  };
  const close = () => {
    save();
    store.ui({ settingsOpen: false });
  };
  const runTest = async () => {
    const cfg = save();
    setTest({ state: 'busy' });
    try {
      await testConnection(cfg);
      setTest({ state: 'ok', msg: 'تم الاتصال بنجاح ✓' });
    } catch (e) {
      setTest({ state: 'err', msg: String((e as Error).message ?? e) });
    }
  };

  return (
    <div className={cx('fixed inset-0 z-[60] grid place-items-center bg-black/55 p-4 backdrop-blur-sm', leaving ? 'opacity-0 transition-opacity duration-200' : 'animate-fade-in')} onClick={close} data-testid="settings-modal">
      <div className="glass-strong scroll-thin max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-3xl p-6 animate-fade-up" onClick={(e: MouseEvent) => e.stopPropagation()} onKeyDown={(e: KeyboardEvent) => {
          e.stopPropagation();
          if (e.key === 'Escape') close();
        }}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">الإعدادات</h2>
          <button className="btn h-8 w-8 rounded-full p-0!" onClick={close} aria-label="إغلاق">
            <LuX />
          </button>
        </div>

        <ServerSection />

        <div className="my-6 h-px bg-white/8" />

        <section className="space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-bold text-emerald-300">
            <LuKeyRound /> OpenAI من المتصفح (بدون خادم)
          </div>
          <p className="text-[12px] leading-6 text-slate-400">
            يُستخدم فقط عندما لا يكون خادم ArtiCode متصلاً. يُرسل الطلب مباشرة من متصفحك إلى OpenAI، والمفتاح يبقى في ذاكرة الصفحة إلا إذا فعّلت «تذكر المفتاح». للمهام الحقيقية وواتساب استخدم الخادم (المفتاح يبقى في ملف .env).
          </p>
          <label className="block">
            <span className="mb-1 block text-[12px] text-slate-300">مفتاح API</span>
            <input type="password" value={key} onChange={(e: ChangeEvent<HTMLInputElement>) => setKey(e.target.value)} placeholder="sk-…" dir="ltr" className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[13px] text-white placeholder:text-slate-600 focus:border-emerald-300/50 focus:outline-none" data-testid="api-key" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[12px] text-slate-300">النموذج</span>
              <input value={model} onChange={(e: ChangeEvent<HTMLInputElement>) => setModel(e.target.value)} dir="ltr" className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[13px] text-white focus:outline-none" data-testid="api-model" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-slate-300">عنوان الخادم</span>
              <input value={baseUrl} onChange={(e: ChangeEvent<HTMLInputElement>) => setBaseUrl(e.target.value)} dir="ltr" className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[12px] text-white focus:outline-none" />
            </label>
          </div>
          <Toggle on={remember} onChange={setRemember} label="تذكر المفتاح على هذا الجهاز" hint="يُحفظ في localStorage لهذا المتصفح فقط" />
          <div className="flex items-center gap-3">
            <button className="btn" onClick={runTest} disabled={!key || test.state === 'busy'} data-testid="api-test">
              {test.state === 'busy' ? 'جارٍ الاختبار…' : 'اختبار الاتصال'}
            </button>
            {test.msg && <span className={cx('text-[12px]', test.state === 'ok' ? 'text-emerald-300' : 'text-red-300')}>{test.msg}</span>}
          </div>
        </section>

        <div className="my-6 h-px bg-white/8" />

        <section className="space-y-2.5">
          <div className="text-[13px] font-bold text-cyan-300">التصوير والعرض</div>
          <Toggle on={ui.autoFocus} onChange={(v) => store.ui({ autoFocus: v })} label="التركيز التلقائي للكاميرا" hint="تنتقل الكاميرا تلقائياً إلى الموظف الذي يبدأ العمل" />
          <Toggle on={ui.captions} onChange={(v) => store.ui({ captions: v })} label="عناوين توضيحية أسفل الشاشة" hint="تشرح ما يحدث في كل مرحلة أثناء التصوير" />
          <Toggle on={ui.autoApprove} onChange={(v) => store.ui({ autoApprove: v })} label="الموافقة التلقائية" hint="تعتمد طلبات الموافقة بعد 4 ثوانٍ (مفيد للتصوير المنفرد)" testId="auto-approve" />
          <Toggle on={ui.quality === 'high'} onChange={(v) => store.ui({ quality: v ? 'high' : 'balanced' })} label="جودة عالية (Retina)" hint="أوقفها إذا كان الجهاز بطيئاً أثناء التسجيل" />
          <Toggle on={SCENE === 'sanaa'} onChange={(v) => setScene(v ? 'sanaa' : 'classic')} label="عالم باب اليمن (صنعاء القديمة)" hint="أوقفه للعودة إلى المكتب الكلاسيكي. يعيد تحميل الصفحة" testId="scene-sanaa" />
        </section>

        <div className="mt-6 rounded-2xl border border-white/8 bg-white/[0.02] p-4 text-[11.5px] leading-6 text-slate-400">
          <div className="mb-1 font-bold text-slate-200">اختصارات لوحة المفاتيح</div>
          <div className="grid grid-cols-2 gap-x-4">
            <span><kbd className="num">Space</kbd> تشغيل / إيقاف</span>
            <span><kbd className="num">R</kbd> إعادة السيناريو</span>
            <span><kbd className="num">1-4</kbd> اختيار سيناريو</span>
            <span><kbd className="num">+ / -</kbd> السرعة</span>
            <span><kbd className="num">V</kbd> وضع التصوير</span>
            <span><kbd className="num">F</kbd> ملء الشاشة</span>
            <span><kbd className="num">H</kbd> إخفاء الأدوات</span>
            <span><kbd className="num">A</kbd> تبديل 16:9 / 9:16</span>
            <span><kbd className="num">B</kbd> باب اليمن والحي</span>
            <span><kbd className="num">C</kbd> التركيز التلقائي</span>
            <span><kbd className="num">O</kbd> عرض المكتب كاملاً</span>
            <span><kbd className="num">Esc</kbd> خروج / إغلاق</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ServerSection() {
  const srv = useStore((s) => s.server);
  const [url, setUrl] = useState(srv.url);
  const [token, setToken] = useState(srv.token);
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true);
    store.set((s) => ({ server: { ...s.server, url: url.trim(), token: token.trim() } }));
    saveServer({ url: url.trim(), token: token.trim() });
    await connectServer();
    setBusy(false);
  };
  const label = { unknown: 'جارٍ الفحص…', offline: 'غير متصل', online: 'متصل', unauthorized: 'رمز الدخول غير صحيح' }[srv.status];
  const color = srv.status === 'online' ? 'text-emerald-300' : srv.status === 'unauthorized' ? 'text-red-300' : 'text-slate-400';
  return (
    <section className="space-y-3" data-testid="server-settings">
      <div className="flex items-center gap-2 text-[13px] font-bold text-cyan-300">
        <LuServer /> خادم ArtiCode — مهام حقيقية وواتساب
        <span className={cx('ms-auto text-[12px]', color)} data-testid="server-status">
          ● {label}
        </span>
      </div>
      <p className="text-[12px] leading-6 text-slate-400">
        شغّل الخادم بالأمر <code className="rounded bg-white/10 px-1" dir="ltr">npm start</code> وافتح الرابط الذي يطبعه (يحتوي رمز الدخول). عندها تُنفذ المهام فعلياً على الخادم وتُحفظ مخرجاتها، وتصلك التحديثات على واتساب.
      </p>
      {srv.status === 'online' && (
        <div className="grid grid-cols-3 gap-2 text-[12px]">
          <div className="rounded-xl bg-white/[0.04] p-2.5">
            <div className="text-slate-400">{srv.provider || 'OpenAI'}</div>
            <div className={srv.openai ? 'font-bold text-emerald-300' : 'font-bold text-red-300'}>{srv.openai ? `✓ ${srv.model}` : '✗ أضف DEEPSEEK_API_KEY أو OPENAI_API_KEY'}</div>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5">
            <div className="text-slate-400">واتساب</div>
            <div className={srv.whatsapp.enabled ? 'font-bold text-emerald-300' : 'font-bold text-slate-300'} dir="auto">
              {srv.whatsapp.enabled ? `✓ ${srv.whatsapp.number || 'مفعّل'}` : 'غير مفعّل'}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5" data-testid="gh-settings">
            <div className="text-slate-400">GitHub</div>
            <div className={srv.github.enabled ? 'font-bold text-emerald-300' : 'font-bold text-slate-300'} dir="auto">
              {srv.github.enabled ? `✓ ${srv.github.repos.length} ${srv.github.repos.length === 1 ? 'مستودع' : 'مستودعات'}` : 'غير مفعّل'}
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <input value={url} onChange={(e: ChangeEvent<HTMLInputElement>) => setUrl(e.target.value)} placeholder="نفس العنوان (افتراضي)" dir="ltr" className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[12px] text-white placeholder:text-slate-600 focus:outline-none" />
        <input value={token} onChange={(e: ChangeEvent<HTMLInputElement>) => setToken(e.target.value)} placeholder="رمز الدخول" type="password" dir="ltr" className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[12px] text-white placeholder:text-slate-600 focus:outline-none" data-testid="server-token" />
        <button className="btn" onClick={connect} disabled={busy} data-testid="server-connect">
          {busy ? '…' : 'اتصال'}
        </button>
      </div>
    </section>
  );
}
