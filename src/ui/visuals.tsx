// Rich, purely illustrative visuals for demo deliverables and final reports.
import type { ReactNode } from 'react';

function Phone({ children, tint = '#0ea5a4' }: { children: ReactNode; tint?: string }) {
  return (
    <div className="relative h-[240px] w-[132px] shrink-0 rounded-[22px] border-[3px] border-slate-700 bg-slate-950 p-1.5 shadow-xl" style={{ boxShadow: `0 18px 40px -12px ${tint}66` }}>
      <div className="absolute left-1/2 top-1.5 z-10 h-3 w-10 -translate-x-1/2 rounded-full bg-black" />
      <div className="h-full overflow-hidden rounded-[16px] bg-white text-slate-900">{children}</div>
    </div>
  );
}

function MawidLogo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <rect x="4" y="7" width="32" height="28" rx="7" fill="#fff" />
      <rect x="4" y="7" width="32" height="9" rx="4" fill="#99f6e4" />
      <rect x="11" y="3" width="3" height="8" rx="1.5" fill="#fff" />
      <rect x="26" y="3" width="3" height="8" rx="1.5" fill="#fff" />
      <path d="M13 25 l5 5 l10 -11" stroke="#0d9488" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Phones() {
  return (
    <div className="flex flex-wrap justify-center gap-3 py-2" dir="rtl">
      <Phone>
        <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-teal-400 to-teal-700 text-white">
          <MawidLogo size={46} />
          <div className="text-lg font-bold">موعِد</div>
          <div className="text-[9px] opacity-80">احجز موعدك في ثوانٍ</div>
        </div>
      </Phone>
      <Phone>
        <div className="p-2 pt-5">
          <div className="text-[10px] font-bold">مرحباً سارة 👋</div>
          <div className="mt-1.5 rounded-lg bg-slate-100 px-2 py-1 text-[8px] text-slate-400">ابحث عن عيادة أو صالون…</div>
          <div className="mt-2 flex gap-1">
            {['أسنان', 'تجميل', 'جلدية'].map((c, i) => (
              <span key={c} className={'rounded-full px-1.5 py-0.5 text-[7px] ' + (i === 0 ? 'bg-teal-500 text-white' : 'bg-slate-100')}>
                {c}
              </span>
            ))}
          </div>
          {['عيادة الابتسامة', 'مركز النخبة', 'صالون لمسة'].map((n, i) => (
            <div key={n} className="mt-2 flex items-center gap-1.5 rounded-lg border border-slate-100 p-1.5">
              <div className="h-6 w-6 rounded-md" style={{ background: ['#5eead4', '#a5b4fc', '#f9a8d4'][i] }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[8px] font-bold">{n}</div>
                <div className="text-[7px] text-slate-400">أقرب موعد: {['10:30', '12:00', '4:15'][i]}</div>
              </div>
              <span className="text-[7px] text-amber-500">★ 4.{8 - i}</span>
            </div>
          ))}
        </div>
      </Phone>
      <Phone>
        <div className="p-2 pt-5">
          <div className="text-[10px] font-bold">اختر الموعد</div>
          <div className="mt-1.5 grid grid-cols-7 gap-0.5 text-center text-[7px]">
            {Array.from({ length: 21 }, (_, i) => (
              <span key={i} className={'rounded py-0.5 ' + (i === 9 ? 'bg-teal-500 font-bold text-white' : i % 7 === 5 ? 'text-slate-300' : 'bg-slate-50')}>
                {i + 1}
              </span>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 text-[7px]">
            {['9:00', '9:30', '10:30', '11:00', '12:30', '1:00'].map((t, i) => (
              <span key={t} className={'rounded border py-0.5 text-center ' + (i === 2 ? 'border-teal-500 bg-teal-50 font-bold text-teal-700' : 'border-slate-200')}>
                {t}
              </span>
            ))}
          </div>
          <div className="mt-3 rounded-lg bg-teal-500 py-1.5 text-center text-[9px] font-bold text-white">تأكيد الحجز</div>
        </div>
      </Phone>
    </div>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white/[0.04] p-3">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-teal-400 to-teal-700 shadow-lg">
        <MawidLogo size={40} />
      </div>
      <div className="flex-1">
        <div className="mb-1.5 flex gap-1.5">
          {['#0d9488', '#2dd4bf', '#99f6e4', '#f59e0b', '#0f172a'].map((c) => (
            <div key={c} className="h-6 w-6 rounded-md ring-1 ring-white/20" style={{ background: c }} />
          ))}
        </div>
        <div className="text-[11px] text-slate-400">الخط: IBM Plex Sans Arabic — الأيقونة: تقويم + علامة صح</div>
      </div>
    </div>
  );
}

export function Pricing() {
  const tiers = [
    { n: 'الأساسية', p: '49$', f: ['موظف واحد', 'تذكيرات تلقائية'], c: '#94a3b8' },
    { n: 'المتقدمة', p: '129$', f: ['حتى 10 موظفين', 'تقارير وتحليلات'], c: '#22d3ee', hot: true },
    { n: 'المؤسسات', p: 'حسب الطلب', f: ['فروع متعددة', 'ربط API'], c: '#a78bfa' },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {tiers.map((t) => (
        <div key={t.n} className="relative rounded-xl border bg-white/[0.03] p-2.5 text-center" style={{ borderColor: t.c + '55' }}>
          {t.hot && <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-cyan-300 px-2 text-[9px] font-bold text-slate-900">الأكثر طلباً</span>}
          <div className="text-[11px] font-bold" style={{ color: t.c }}>
            {t.n}
          </div>
          <div className="num my-1 text-lg font-bold text-white">{t.p}</div>
          {t.f.map((f) => (
            <div key={f} className="text-[10px] text-slate-400">
              ✓ {f}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Bottle({ c1, c2 }: { c1: string; c2: string }) {
  return (
    <svg viewBox="0 0 60 80" className="h-14 w-12">
      <rect x="24" y="4" width="12" height="10" rx="2" fill="#d4a373" />
      <rect x="20" y="13" width="20" height="6" rx="2" fill="#bc8a5f" />
      <rect x="10" y="19" width="40" height="56" rx="12" fill={c1} />
      <rect x="10" y="19" width="40" height="56" rx="12" fill="url(#gl)" opacity=".5" />
      <rect x="18" y="40" width="24" height="14" rx="3" fill={c2} opacity=".85" />
      <defs>
        <linearGradient id="gl" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset=".4" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Storefront() {
  const items = [
    ['عود ملكي', '#7c2d12', '#fbbf24', '320'],
    ['مسك الليل', '#1e1b4b', '#c4b5fd', '240'],
    ['ورد طائفي', '#9d174d', '#fbcfe8', '280'],
    ['عنبر ذهبي', '#78350f', '#fde68a', '260'],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#fdf8f1] text-stone-800" dir="rtl">
      <div className="flex items-center gap-1.5 bg-stone-200/70 px-2 py-1">
        <span className="h-2 w-2 rounded-full bg-red-400" />
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span className="mx-auto rounded bg-white/80 px-6 py-0.5 text-[8px] text-stone-500" dir="ltr">
          abaq.store
        </span>
      </div>
      <div className="flex items-center justify-between px-3 py-1.5 text-[10px]">
        <span className="text-sm font-bold text-amber-800">عَبَق</span>
        <span className="text-stone-500">العطور • الهدايا • العروض</span>
        <span>🛍️ 2</span>
      </div>
      <div className="mx-3 rounded-lg bg-gradient-to-l from-amber-900 to-amber-700 px-3 py-3 text-amber-50">
        <div className="text-[12px] font-bold">افتتاح «عبق» — خصم 15%</div>
        <div className="text-[9px] opacity-80">عطور شرقية بلمسة عصرية</div>
      </div>
      <div className="grid grid-cols-4 gap-2 p-3">
        {items.map(([n, c1, c2, p]) => (
          <div key={n} className="rounded-lg bg-white p-1.5 text-center shadow-sm">
            <div className="grid place-items-center rounded-md bg-amber-50 py-1">
              <Bottle c1={c1} c2={c2} />
            </div>
            <div className="mt-1 text-[9px] font-bold">{n}</div>
            <div className="num text-[9px] text-amber-700">{p} ر.س</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Ads() {
  const ads = [
    ['أسرع', 'نشر في دقائق لا أيام', 'from-cyan-500 to-blue-700'],
    ['أذكى', 'توسع تلقائي مع زوارك', 'from-violet-500 to-fuchsia-700'],
    ['أوفر', 'ادفع على قدر استخدامك', 'from-emerald-500 to-teal-700'],
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {ads.map(([h, s, g]) => (
        <div key={h} className={`relative aspect-square overflow-hidden rounded-xl bg-gradient-to-br ${g} p-2.5 text-white shadow-lg`}>
          <div className="absolute -end-4 -top-4 h-16 w-16 rounded-full bg-white/15" />
          <div className="absolute -bottom-6 -start-6 h-20 w-20 rounded-full bg-black/15" />
          <div className="relative font-display text-[9px] font-bold tracking-widest opacity-80" dir="ltr">
            ArtiCode Cloud
          </div>
          <div className="relative mt-2 text-2xl font-black">{h}</div>
          <div className="relative text-[10px] opacity-90">{s}</div>
          <div className="absolute bottom-2 start-2.5 rounded-full bg-white px-2 py-0.5 text-[8px] font-bold text-slate-900">جرّب مجاناً</div>
        </div>
      ))}
    </div>
  );
}

export function ContentCalendar() {
  const types = ['#22d3ee', '#a78bfa', '#f472b6', '#fbbf24'];
  return (
    <div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 21 }, (_, i) => (
          <div key={i} className="aspect-square rounded-md bg-white/[0.05] p-1">
            <div className="num text-[8px] text-slate-500">{i + 1}</div>
            <div className="mt-0.5 flex flex-wrap gap-0.5">
              {Array.from({ length: 1 + ((i * 7) % 3) }, (_, k) => (
                <span key={k} className="h-1.5 w-1.5 rounded-full" style={{ background: types[(i + k) % 4] }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-400">
        {['تعليمي', 'قصص', 'عروض', 'بث مباشر'].map((t, i) => (
          <span key={t} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: types[i] }} />
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BudgetDonut() {
  const parts = [
    ['Instagram', 40, '#f472b6'],
    ['TikTok', 25, '#22d3ee'],
    ['Google', 25, '#fbbf24'],
    ['مؤثرون', 10, '#a78bfa'],
  ] as const;
  let acc = 0;
  const R = 36, C = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="14" />
        {parts.map(([n, v, c]) => {
          const el = <circle key={n} cx="50" cy="50" r={R} fill="none" stroke={c} strokeWidth="14" strokeDasharray={`${(v / 100) * C - 1.5} ${C}`} strokeDashoffset={-((acc / 100) * C)} />;
          acc += v;
          return el;
        })}
      </svg>
      <div className="space-y-1.5">
        <div className="num text-lg font-bold text-white">12,000$</div>
        {parts.map(([n, v, c]) => (
          <div key={n} className="flex items-center gap-2 text-[11px] text-slate-300">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
            <span className="w-16">{n}</span>
            <span className="num font-bold">{v}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RootCause() {
  const steps = [
    ['طلب رمز الدفع', '0 ث', '#60a5fa'],
    ['شاشة المراجعة', '+75 ث', '#fbbf24'],
    ['انتهاء المهلة (60 ث)', '✗', '#f87171'],
  ];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        {steps.map(([n, t, c], i) => (
          <div key={n} className="flex flex-1 items-center gap-1.5">
            <div className="flex-1 rounded-lg border px-2 py-1.5 text-center" style={{ borderColor: c + '66', background: c + '14' }}>
              <div className="text-[10.5px] font-bold" style={{ color: c }}>
                {n}
              </div>
              <div className="num text-[9px] text-slate-400">{t}</div>
            </div>
            {i < steps.length - 1 && <span className="text-slate-500">←</span>}
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2 py-1.5 text-center text-[10.5px] font-semibold text-emerald-200">الحل: طلب الرمز لحظة الضغط على «ادفع» + إعادة محاولة تلقائية</div>
    </div>
  );
}

export function Diff() {
  const lines: [string, string][] = [
    [' ', 'async function checkout(cart) {'],
    ['-', '  const token = await payments.getToken(); // too early'],
    ['-', '  await showReview(cart);'],
    ['+', '  await showReview(cart);'],
    ['+', '  const token = await withRetry(() => payments.getToken());'],
    [' ', '  return payments.charge(cart.total, token);'],
    [' ', '}'],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0b1020] font-mono text-[10.5px] leading-5" dir="ltr">
      <div className="border-b border-white/10 px-3 py-1 text-[10px] text-slate-400">src/payments/checkout.ts</div>
      {lines.map(([k, l], i) => (
        <div key={i} className={'px-3 ' + (k === '-' ? 'bg-red-500/15 text-red-200' : k === '+' ? 'bg-emerald-500/15 text-emerald-200' : 'text-slate-300')}>
          <span className="me-2 select-none opacity-60">{k}</span>
          {l}
        </div>
      ))}
    </div>
  );
}

export function Tests() {
  return (
    <div className="grid grid-cols-2 items-start gap-2">
      {[
        ['قبل الإصلاح', 63, '#f87171'],
        ['بعد الإصلاح', 99.8, '#34d399'],
      ].map(([n, v, c]) => (
        <div key={n as string} className="rounded-xl bg-white/[0.04] p-2.5">
          <div className="text-[10.5px] text-slate-400">{n} — نجاح الدفع</div>
          <div className="num text-xl font-bold" style={{ color: c as string }}>
            {v}%
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: `${v}%`, background: c as string }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Timeline({ items }: { items: [string, string, string][] }) {
  return (
    <div className="relative flex justify-between gap-1 pt-1">
      <div className="absolute inset-x-4 top-[14px] h-0.5 bg-gradient-to-l from-cyan-300/60 via-violet-400/60 to-emerald-300/60" />
      {items.map(([t, n, c]) => (
        <div key={n} className="relative z-10 flex flex-1 flex-col items-center text-center">
          <span className="grid h-7 w-7 place-items-center rounded-full border-2 bg-[#0b1020] text-[10px] font-bold" style={{ borderColor: c, color: c }}>
            ●
          </span>
          <span className="num mt-1 text-[10px] font-bold text-white">{t}</span>
          <span className="text-[9.5px] text-slate-400">{n}</span>
        </div>
      ))}
    </div>
  );
}

const DELIVERABLES: Record<string, () => ReactNode> = {
  phones: Phones,
  brand: Brand,
  pricing: Pricing,
  storefront: Storefront,
  ads: Ads,
  calendar: ContentCalendar,
  budget: BudgetDonut,
  rootcause: RootCause,
  diff: Diff,
  tests: Tests,
};

export function DeliverableVisual({ id }: { id: string }) {
  const C = DELIVERABLES[id];
  if (!C) return null;
  return <div className="mt-3">{C()}</div>;
}

export function ScenarioVisual({ id }: { id: string }) {
  switch (id) {
    case 'app-launch':
      return (
        <div className="space-y-4">
          <Phones />
          <Timeline items={[['ي-14', 'التخطيط', '#22d3ee'], ['ي-10', 'التصميم', '#f472b6'], ['ي-5', 'التطوير', '#22d3ee'], ['ي-2', 'الاختبار', '#a78bfa'], ['ي-0', 'الإطلاق', '#34d399']]} />
        </div>
      );
    case 'ecommerce':
      return (
        <div className="grid items-start gap-3 @3xl:grid-cols-[1.6fr_1fr]">
          <Storefront />
          <div className="space-y-2">
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3">
              <div className="text-[11px] text-emerald-200">طلب تجريبي</div>
              <div className="num text-2xl font-bold text-white">#1001</div>
              <div className="mt-1 text-[11px] text-slate-300">عود ملكي × 1 — تم الدفع ✓ — قيد الشحن</div>
            </div>
            <Pricing />
          </div>
        </div>
      );
    case 'campaign':
      return (
        <div className="grid items-center gap-4 @3xl:grid-cols-[1.5fr_1fr]">
          <Ads />
          <BudgetDonut />
        </div>
      );
    case 'incident':
      return (
        <div className="space-y-3">
          <Timeline items={[['00:00', 'التنبيه', '#f87171'], ['00:08', 'إعادة الإنتاج', '#fbbf24'], ['00:21', 'السبب الجذري', '#a78bfa'], ['00:38', 'الإصلاح', '#22d3ee'], ['00:55', 'النشر', '#34d399']]} />
          <div className="grid items-start gap-3 @3xl:grid-cols-2">
            <Diff />
            <Tests />
          </div>
        </div>
      );
    default:
      return null;
  }
}
