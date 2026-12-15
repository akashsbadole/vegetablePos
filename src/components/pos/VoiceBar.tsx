'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Volume2, VolumeX } from 'lucide-react';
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
  network: 'Voice needs internet — tap the vegetables instead',
  'no-speech': 'Heard nothing — tap the mic and try again',
};

interface Props {
  lang: VoiceLang; speakOn: boolean; onLang: (l: VoiceLang) => void; onSpeakToggle: () => void;
  onHeard: (alts: string[]) => { ok: boolean; note: string }; children: React.ReactNode;
}

export default function VoiceBar({ lang, speakOn, onLang, onSpeakToggle, onHeard, children }: Props) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [fb, setFb] = useState<{ heard: string; ok: boolean; note: string } | null>(null);
  const rec = useRef<Rec | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;
  const supported = !!getCtor();

  useEffect(() => () => rec.current?.abort(), []);
  useEffect(() => { if (!fb) return; const t = setTimeout(() => setFb(null), 9000); return () => clearTimeout(t); }, [fb]);

  const toggle = () => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = getCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang; r.continuous = false; r.interimResults = true; r.maxAlternatives = 3;
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      const alts: string[] = [];
      for (let i = 0; i < res.length; i++) alts.push(res[i].transcript);
      if (!res.isFinal) { setInterim(alts[0] ?? ''); return; }
      setInterim('');
      setFb({ heard: alts[0] ?? '', ...heard.current(alts) });
    };
    r.onerror = (e) => setFb({ heard: '', ok: false, note: ERRORS[e.error] ?? `Voice error: ${e.error}` });
    r.onend = () => { setListening(false); setInterim(''); };
    rec.current = r;
    try { r.start(); setListening(true); setFb(null); } catch { setListening(false); }
  };

  const cur = LANGS.find((x) => x.v === lang) ?? LANGS[0];
  const next = () => onLang(LANGS[(LANGS.findIndex((x) => x.v === lang) + 1) % LANGS.length].v);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {children}
        <button onClick={toggle} disabled={!supported} aria-label="Voice order" title={supported ? 'Tap and speak: “2 kilo onion, 500 gram tomato”' : 'Voice input needs Chrome'}
          className={`grid min-h-[48px] min-w-[48px] shrink-0 place-items-center rounded font-headline text-on-upi transition disabled:opacity-30 ${listening ? 'animate-pulse bg-udhar ring-4 ring-udhar-container' : 'bg-upi hover:opacity-90'}`}><Mic size={20} aria-hidden="true" /></button>
        <button onClick={next} aria-label="Voice language" aria-pressed={lang === 'mr-IN'} title={`Voice language: ${cur.name}`} className={`min-h-[48px] min-w-[48px] shrink-0 rounded border px-2 text-sm font-headline font-semibold transition ${lang === 'mr-IN' ? 'border-primary bg-secondary-container text-on-secondary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}>{cur.l}</button>
        <button onClick={onSpeakToggle} aria-label="Toggle spoken replies" aria-pressed={speakOn} className={`grid min-h-[48px] min-w-[48px] shrink-0 place-items-center rounded border transition ${speakOn ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'}`}>{speakOn ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}</button>
      </div>
      {listening && <div className="rounded bg-udhar-container px-3 py-2 text-sm font-semibold text-on-udhar-container">🎤 Listening… {interim}</div>}
      {!listening && fb && (
        <div className={`rounded px-3 py-2 text-sm font-semibold ${fb.ok ? 'bg-secondary-container text-on-secondary-container' : 'bg-hold-container text-on-hold-container'}`}>
          {fb.heard && <span className="block text-sm opacity-70">Heard: “{fb.heard}”</span>}{fb.note}
        </div>
      )}
    </div>
  );
}
