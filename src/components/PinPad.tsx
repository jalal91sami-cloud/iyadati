import { useEffect, useState } from 'react';
import { Icon } from './ui';

export function PinPad({ length = 4, onSubmit, error }: { length?: number; onSubmit: (pin: string) => Promise<boolean> | boolean; error?: string }) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);

  const press = async (d: string) => {
    if (pin.length >= length) return;
    const next = pin + d;
    setPin(next);
    if (next.length === length) {
      const ok = await onSubmit(next);
      if (!ok) {
        setShake(true);
        setTimeout(() => {
          setShake(false);
          setPin('');
        }, 450);
      }
    }
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) void press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  return (
    <div className="mx-auto w-full max-w-xs">
      <div className={`mb-5 flex justify-center gap-3 ${shake ? 'animate-[pop_.4s]' : ''}`} dir="ltr">
        {Array.from({ length }).map((_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full border-2 transition ${
              shake ? 'border-danger bg-danger' : i < pin.length ? 'border-brand-600 bg-brand-600' : 'border-slate-300 dark:border-slate-600'
            }`}
          />
        ))}
      </div>
      {error && <p className="mb-3 text-center text-sm text-danger">{error}</p>}
      <div className="grid grid-cols-3 gap-3" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} className="btn-ghost h-16 text-2xl tabular" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button className="btn-ghost h-16 text-2xl tabular" onClick={() => press('0')}>
          0
        </button>
        <button className="btn-ghost h-16" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="مسح">
          <Icon.Arrow className="h-6 w-6 rotate-180" />
        </button>
      </div>
    </div>
  );
}
