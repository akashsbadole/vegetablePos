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
          className={`grid min-h-[56px] min-w-[56px] short:min-h-[44px] short:min-w-[44px] place-items-center rounded-xl font-black text-white disabled:opacity-30 ${listening ? 'animate-pulse bg-red-600 ring-4 ring-red-300' : 'bg-indigo-600'}`}><Mic /></button>
        <button onClick={next} aria-label="Voice language" title={`Voice language: ${cur.name}`} className="min-h-[56px] min-w-[56px] short:min-h-[44px] short:min-w-[44px] rounded-xl bg-slate-200 text-lg font-black">{cur.l}</button>
        <button onClick={onSpeakToggle} aria-label="Toggle spoken replies" className={`grid min-h-[56px] min-w-[56px] short:min-h-[44px] short:min-w-[44px] place-items-center rounded-xl ${speakOn ? 'bg-green-600 text-white' : 'bg-slate-200'}`}>{speakOn ? <Volume2 /> : <VolumeX />}</button>
      </div>
      {listening && <div className="rounded-xl bg-red-50 px-3 py-2 text-base font-bold text-red-700">🎤 Listening… {interim}</div>}
      {!listening && fb && (
        <div className={`rounded-xl px-3 py-2 text-base font-bold ${fb.ok ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
          {fb.heard && <span className="block text-sm opacity-70">Heard: “{fb.heard}”</span>}{fb.note}
        </div>
      )}
    </div>
  );
}
