'use client';
import { useEffect, useRef, useState } from 'react';
import { Hand, Mic, Volume2, VolumeX } from 'lucide-react';
import type { VoiceLang } from '@/lib/pos';

interface Alt { transcript: string }
interface Res { length: number; isFinal: boolean; [i: number]: Alt }
interface RecEvent { results: { length: number; [i: number]: Res } }
interface Rec {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: RecEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
type RecCtor = new () => Rec;
const getCtor = (): RecCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const LANGS: { v: VoiceLang; l: string; name: string }[] = [{ v: 'hi-IN', l: 'हि', name: 'Hindi' }, { v: 'mr-IN', l: 'मरा', name: 'Marathi' }, { v: 'en-IN', l: 'EN', name: 'English' }];
const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone blocked — allow it in browser settings (needs https or localhost)',
  'service-not-allowed': 'Microphone blocked — allow it in browser settings (needs https or localhost)',
  network: 'Voice recognition needs internet — type the command below or tap the vegetables',
  'no-speech': 'Heard nothing — tap the mic and try again',
};

interface Props {
  lang: VoiceLang; speakOn: boolean; onLang: (l: VoiceLang) => void; onSpeakToggle: () => void;
  onHeard: (alts: string[]) => { ok: boolean; note: string }; children: React.ReactNode;
  voiceMode?: 'tap' | 'hold'; onVoiceMode?: (m: 'tap' | 'hold') => void;
}

export default function VoiceBar({ lang, speakOn, onLang, onSpeakToggle, onHeard, children, voiceMode = 'tap', onVoiceMode }: Props) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [fb, setFb] = useState<{ heard: string; ok: boolean; note: string } | null>(null);
  const [fallback, setFallback] = useState(false);
  const [typed, setTyped] = useState('');
  const [online, setOnline] = useState(true);
  const rec = useRef<Rec | null>(null);
  const holding = useRef(false);
  const heard = useRef(onHeard);
  heard.current = onHeard;
  const supported = typeof window !== 'undefined' && !!getCtor();
  const showTyped = !supported || !online || fallback;

  useEffect(() => () => { holding.current = false; rec.current?.abort(); }, []);
  useEffect(() => { if (!fb) return; const t = setTimeout(() => setFb(null), 9000); return () => clearTimeout(t); }, [fb]);
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const start = () => {
    if (listening) return;
    const Ctor = getCtor();
    if (!Ctor) { setFallback(true); setFb({ heard: '', ok: false, note: 'Voice input needs Chrome or Edge — type the command below instead.' }); return; }
    if (!navigator.onLine) { setFallback(true); setFb({ heard: '', ok: false, note: 'Offline — voice model unavailable, type the command below or tap vegetables.' }); return; }
    const r = new Ctor();
    r.lang = lang; r.continuous = false; r.interimResults = true; r.maxAlternatives = 3;
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      const alts: string[] = [];
      for (let i = 0; i < res.length; i++) alts.push(res[i].transcript);
      if (!res.isFinal) { setInterim(alts[0] ?? ''); return; }
      setInterim(''); setFallback(false);
      setFb({ heard: alts[0] ?? '', ...heard.current(alts) });
    };
    r.onerror = (e) => {
      if (e.error === 'aborted') return;
      if (e.error === 'network') setFallback(true);
      setFb({ heard: '', ok: false, note: ERRORS[e.error] ?? `Voice error: ${e.error}` });
    };
    r.onend = () => { holding.current = false; setListening(false); setInterim(''); if (rec.current === r) rec.current = null; };
    rec.current = r;
    try { r.start(); setListening(true); setFb(null); } catch { holding.current = false; setListening(false); }
  };

  const stop = () => { holding.current = false; rec.current?.stop(); };

  const onSubmitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    setFb({ heard: text, ...heard.current([text]) });
  };

  const cur = LANGS.find((x) => x.v === lang) ?? LANGS[0];
  const next = () => onLang(LANGS[(LANGS.findIndex((x) => x.v === lang) + 1) % LANGS.length].v);
  const hold = voiceMode === 'hold';
  const micCls = `grid min-h-[48px] min-w-[48px] shrink-0 touch-none select-none place-items-center rounded font-headline text-on-upi transition disabled:opacity-30 ${listening ? 'animate-pulse bg-udhar ring-4 ring-udhar-container' : 'bg-upi hover:opacity-90'}`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {children}
        <button
          type="button"
          onClick={hold ? undefined : () => (listening ? stop() : start())}
          onPointerDown={hold ? (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); holding.current = true; start(); } : undefined}
          onPointerUp={hold ? () => { if (holding.current) stop(); } : undefined}
          onPointerCancel={hold ? () => { if (holding.current) stop(); } : undefined}
          onPointerLeave={hold ? () => { if (holding.current) stop(); } : undefined}
          onKeyDown={hold ? (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); holding.current = true; start(); } } : undefined}
          onKeyUp={hold ? (e) => { if ((e.key === ' ' || e.key === 'Enter') && holding.current) { e.preventDefault(); stop(); } } : undefined}
          disabled={!supported}
          aria-label={hold ? 'Hold to talk voice order' : 'Voice order'}
          aria-pressed={listening}
          title={!supported ? 'Voice input needs Chrome/Edge (or type offline command below)' : hold ? 'Press and hold while speaking: "2 kilo onion, 500 gram tomato"' : 'Tap and speak: "2 kilo onion, 500 gram tomato"'}
          className={micCls}><Mic size={20} aria-hidden="true" /></button>
        {onVoiceMode && (
          <button type="button" onClick={() => onVoiceMode(hold ? 'tap' : 'hold')} aria-label="Hold-to-talk mode" aria-pressed={hold}
            title={hold ? 'Hold-to-talk is ON: press and hold the mic while speaking. Tap to switch back.' : 'Switch to hold-to-talk: press and hold the mic while speaking'}
            className={`grid min-h-[48px] min-w-[48px] shrink-0 place-items-center rounded border transition ${hold ? 'border-primary bg-secondary-container text-on-secondary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}><Hand size={20} aria-hidden="true" /></button>
        )}
        <button onClick={next} aria-label="Voice language" aria-pressed={lang === 'mr-IN'} title={`Voice language: ${cur.name}`} className={`min-h-[48px] min-w-[48px] shrink-0 rounded border px-2 text-sm font-headline font-semibold transition ${lang === 'mr-IN' ? 'border-primary bg-secondary-container text-on-secondary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}>{cur.l}</button>
        <button onClick={onSpeakToggle} aria-label="Toggle spoken replies" aria-pressed={speakOn} className={`grid min-h-[48px] min-w-[48px] shrink-0 place-items-center rounded border transition ${speakOn ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'}`}>{speakOn ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}</button>
      </div>
      {listening && <div className="rounded bg-udhar-container px-3 py-2 text-sm font-semibold text-on-udhar-container">🎤 {hold ? 'Listening… release to send' : 'Listening…'} {interim}</div>}
      {!listening && fb && (
        <div className={`rounded px-3 py-2 text-sm font-semibold ${fb.ok ? 'bg-secondary-container text-on-secondary-container' : 'bg-hold-container text-on-hold-container'}`}>
          {fb.heard && <span className="block text-sm opacity-70">Heard: “{fb.heard}”</span>}{fb.note}
        </div>
      )}
      {showTyped && (
        <form onSubmit={onSubmitTyped} className="flex items-center gap-2">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Voice command text" placeholder="Voice offline — type command e.g. 2 kilo onion"
            className="min-h-[44px] min-w-0 flex-1 rounded border border-outline-variant bg-surface-container-lowest px-3 text-sm font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
          <button type="submit" className="min-h-[44px] shrink-0 rounded bg-upi px-3 text-sm font-headline font-bold text-on-upi">Run</button>
        </form>
      )}
    </div>
  );
}
