/**
 * نغمة تنبيه لطيفة (Chime) مُولّدة عبر Web Audio — لا تحتاج ملفات صوتية فتعمل أوفلاين.
 * ملاحظة: المتصفحات تمنع الصوت قبل أول تفاعل للمستخدم، لذا شاشة الانتظار تطلب "لمسة تفعيل" مرة واحدة.
 */
let ctx: AudioContext | null = null;

export function unlockAudio(): boolean {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx.state !== 'closed';
  } catch {
    return false;
  }
}

export const audioReady = () => !!ctx && ctx.state === 'running';

function tone(freq: number, start: number, dur: number, gain = 0.25) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  // نغمة توافقية خفيفة لصوت أدفأ
  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.value = freq * 2;
  const g2 = ctx.createGain();
  g2.gain.value = 0.15;
  osc2.connect(g2).connect(g);
  osc.connect(g).connect(ctx.destination);
  osc.start(start);
  osc2.start(start);
  osc.stop(start + dur + 0.05);
  osc2.stop(start + dur + 0.05);
}

/** ثلاث نغمات صاعدة هادئة (دينغ-دونغ-دينغ) */
export function playChime() {
  if (!ctx) unlockAudio();
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  tone(659.25, t, 0.9); // E5
  tone(830.61, t + 0.28, 0.9); // G#5
  tone(987.77, t + 0.56, 1.4); // B5
}

/** نداء صوتي بالعربية (إن توفر صوت عربي في الجهاز) */
export function announce(text: string) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-IQ';
    const voice = synth.getVoices().find((v) => v.lang.startsWith('ar'));
    if (voice) u.voice = voice;
    else u.lang = 'ar';
    u.rate = 0.9;
    synth.speak(u);
  } catch {
    /* ignore */
  }
}

/** صوت تنبيه قصير للسكرتير */
export function playPing() {
  if (!ctx) unlockAudio();
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  tone(880, t, 0.25, 0.2);
  tone(1174.66, t + 0.18, 0.35, 0.2);
}
