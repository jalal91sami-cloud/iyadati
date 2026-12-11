import { useEffect, useRef, useState } from 'react';
import { useClinic, useOpenAlerts, useToday } from '../hooks/useData';
import { toggleFullscreen, useClock, useWakeLock } from '../hooks/useUi';
import { displayName } from '../lib/format';
import { announce, playChime, unlockAudio } from '../lib/sound';
import { ConnectionBadge, Icon } from '../components/ui';
import { lockSession } from '../lib/clinic';

/**
 * شاشة الانتظار (Waiting Room TV) — بدون قوائم، تباين عالٍ، خطوط ضخمة.
 * تُستدعى النغمة والوميض عند تغيّر (المراجع الحالي أو وقت ندائه) — يشمل "إعادة النداء".
 */
export function TvDisplay({ clinicId }: { clinicId: string }) {
  const clinic = useClinic(clinicId);
  const today = useToday(clinicId);
  const alerts = useOpenAlerts(clinicId);
  const now = useClock(1000);
  const [soundOn, setSoundOn] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const lastCall = useRef<string | null>(null);
  useWakeLock(true);

  const privacy = clinic?.privacy ?? 'first_initial';
  const current = today?.current;
  const callKey = current ? `${current.id}:${current.calledAt}` : '';

  useEffect(() => {
    if (!today) return;
    if (lastCall.current === null) {
      lastCall.current = callKey; // أول تحميل: لا صوت
      return;
    }
    if (callKey && callKey !== lastCall.current) {
      setFlashKey((k) => k + 1);
      if (soundOn) {
        playChime();
        if (clinic?.voiceAnnounce && current) {
          const n = displayName(current.name, privacy);
          setTimeout(() => announce(`المراجع رقم ${current.ticketNo}${n ? `، ${n}` : ''}، يرجى التوجه إلى غرفة الطبيب`), 1800);
        }
      }
    }
    lastCall.current = callKey;
  }, [callKey, today, soundOn, clinic?.voiceAnnounce, current, privacy]);

  const enable = () => {
    unlockAudio();
    setSoundOn(true);
    playChime();
    if (window.top === window) void toggleFullscreen(); // لا ملء شاشة داخل العرض التجريبي
  };

  const onBreak = (alerts ?? []).find((a) => a.kind === 'break5' && Date.now() - a.createdAt < 5 * 60000);
  const upcoming = today?.queue.slice(0, 6) ?? [];
  const messages = clinic?.tvMessages?.length ? clinic.tvMessages : ['نتمنى لكم الشفاء العاجل'];
  const name = current ? displayName(current.name, privacy) : '';

  return (
    <div className="dark relative flex h-screen cursor-none select-none flex-col overflow-hidden bg-[#07101f] text-white">
      {/* الشريط العلوي */}
      <header className="flex items-center gap-5 px-[3vw] py-[1.6vh]">
        <img src="./icons/icon-192.png" alt="" className="h-[7vh] w-[7vh] rounded-2xl bg-white p-1" />
        <div className="leading-tight">
          <div className="text-[3.2vh] font-bold">{clinic?.name ?? 'عيادتي'}</div>
          <div className="text-[2.1vh] text-sky-300">
            {clinic?.doctorName} {clinic?.specialty ? `· ${clinic.specialty}` : ''}
          </div>
        </div>
        <div className="ms-auto flex cursor-default items-center gap-3">
          <ConnectionBadge compact />
          <button className="rounded-lg p-2 text-slate-500 hover:text-white" onClick={() => void toggleFullscreen()} title="ملء الشاشة">
            <Icon.Expand />
          </button>
          <button className="rounded-lg p-2 text-slate-500 hover:text-white" onClick={() => { lockSession('tv'); location.hash = '#/tv'; }} title="قفل">
            <Icon.Lock />
          </button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-[1.6fr_1fr] gap-[2vw] px-[3vw] pb-[2vh]">
        {/* المدعو الآن */}
        <section
          key={flashKey}
          className={`relative flex min-h-0 flex-col items-center justify-center rounded-[3vh] border-[0.5vh] border-emerald-500/60 bg-gradient-to-br from-emerald-500/15 to-teal-700/10 ${flashKey ? 'animate-flash' : ''}`}
        >
          <div className="mb-[2vh] rounded-full bg-emerald-500 px-[3vh] py-[0.8vh] text-[3.2vh] font-bold text-white">
            {current ? 'يرجى التوجه إلى غرفة الطبيب' : 'بانتظار النداء'}
          </div>
          <div className="text-[3vh] text-emerald-200">رقم المراجع</div>
          <div key={callKey} className="tabular text-[26vh] font-bold leading-none text-white drop-shadow-[0_0_40px_rgba(16,185,129,0.45)] animate-pop">
            {current?.ticketNo ?? '—'}
          </div>
          {name && <div className="mt-[2vh] max-w-[90%] truncate text-center text-[7vh] font-bold">{name}</div>}
          {onBreak && (
            <div className="absolute inset-x-[5%] bottom-[3vh] rounded-2xl bg-amber-500 py-[1.5vh] text-center text-[3.4vh] font-bold text-slate-900">
              الطبيب في استراحة قصيرة · نعود إليكم خلال دقائق
            </div>
          )}
        </section>

        {/* القادمون */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-[3vh] border border-white/10 bg-white/[0.04] p-[2.5vh]">
          <div className="mb-[2vh] flex items-center justify-between">
            <h2 className="text-[3.6vh] font-bold text-amber-400">التالي بالدور</h2>
            <span className="rounded-full bg-white/10 px-[1.5vh] py-[0.4vh] text-[2.4vh]">
              بالانتظار: <b className="tabular">{today?.stats.waiting ?? 0}</b>
            </span>
          </div>
          <ol className="min-h-0 flex-1 space-y-[1.4vh] overflow-hidden">
            {upcoming.map((v, i) => (
              <li
                key={v.id}
                className={`flex items-center gap-[2vh] rounded-[2vh] px-[2vh] py-[1vh] ${
                  i === 0 ? 'bg-amber-500/20 ring-2 ring-amber-400/70' : 'bg-white/[0.05]'
                }`}
              >
                <span className={`grid h-[7.5vh] w-[7.5vh] shrink-0 place-items-center rounded-[1.6vh] text-[4.4vh] font-bold tabular ${v.priority ? 'bg-red-500' : i === 0 ? 'bg-amber-500 text-slate-900' : 'bg-white/10'}`}>
                  {v.ticketNo}
                </span>
                <span className="truncate text-[3.6vh] font-semibold">{displayName(v.name, privacy) || `المراجع رقم ${v.ticketNo}`}</span>
                {v.priority === 1 && <span className="ms-auto rounded-full bg-red-500 px-[1.2vh] text-[2vh] font-bold">طارئ</span>}
              </li>
            ))}
            {upcoming.length === 0 && <li className="pt-[6vh] text-center text-[3vh] text-slate-400">لا يوجد مراجعون بالانتظار</li>}
          </ol>
        </section>
      </main>

      {/* الشريط السفلي */}
      <footer className="flex shrink-0 items-center gap-[2vw] overflow-hidden bg-gradient-to-l from-sky-700 to-teal-800 px-[3vw] py-[1.4vh] text-[2.8vh]">
        <div className="shrink-0 font-bold">{clinic?.name}</div>
        {/* شريط رسائل متحرك (يتحرك من اليسار لليمين كما في الشاشات العربية) */}
        <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
          <span className="inline-block pe-[100%] animate-marquee">{messages.join('   ✦   ')}</span>
        </div>
        <div className="shrink-0 text-end leading-tight">
          <div className="tabular text-[3.4vh] font-bold">{now.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}</div>
          <div className="text-[1.9vh] text-sky-100">{now.toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </div>
      </footer>

      {/* تفعيل الصوت (سياسة المتصفحات تتطلب لمسة واحدة) */}
      {!soundOn && (
        <button onClick={enable} className="absolute inset-0 z-40 grid cursor-pointer place-items-center bg-black/70 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-3xl bg-white/10 px-12 py-10 text-center">
            <Icon.Volume className="h-16 w-16 text-emerald-400" />
            <div className="text-[4vh] font-bold">اضغط لتشغيل شاشة الانتظار</div>
            <div className="text-[2.2vh] text-slate-300">لتفعيل نغمة النداء والعرض بملء الشاشة</div>
          </div>
        </button>
      )}
    </div>
  );
}
