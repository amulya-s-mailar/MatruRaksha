import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { isNative } from './platform';

type WebSR = { new (): { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void; start: () => void } };
const webSR = (): WebSR | null => {
  const w = window as unknown as { SpeechRecognition?: WebSR; webkitSpeechRecognition?: WebSR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export async function speechAvailable(): Promise<boolean> {
  if (isNative()) {
    try {
      return (await SpeechRecognition.available()).available;
    } catch {
      return false;
    }
  }
  return webSR() !== null;
}

/** One utterance → text. Result is a suggestion only; the user must confirm it. */
export async function listenOnce(lang: 'kn-IN' | 'en-IN'): Promise<string> {
  if (isNative()) {
    const perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('denied');
    const r = await SpeechRecognition.start({ language: lang, maxResults: 1, partialResults: false, popup: true });
    return r.matches?.[0] ?? '';
  }
  const SR = webSR();
  if (!SR) throw new Error('unavailable');
  return new Promise((resolve, reject) => {
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let text = '';
    rec.onresult = (e) => (text = e.results[0]?.[0]?.transcript ?? '');
    rec.onerror = (e) => reject(new Error(e.error === 'not-allowed' ? 'denied' : e.error));
    rec.onend = () => resolve(text);
    rec.start();
  });
}

const NO = ['ಇಲ್ಲ', 'ಇಲ್ಲಾ', 'ಬೇಡ', 'ಆಗಿಲ್ಲ', 'no', 'nope', 'not'];
const YES = ['ಹೌದು', 'ಹೂಂ', 'ಹೂ', 'ಇದೆ', 'ಆಗಿದೆ', 'ಹಾಂ', 'yes', 'yeah', 'haan', 'ha'];

/** Suggests yes/no from a transcript (negatives checked first). null = unclear. */
export function parseYesNo(text: string): boolean | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (NO.some((w) => t.includes(w))) return false;
  if (YES.some((w) => t.includes(w))) return true;
  return null;
}

export function speak(text: string, lang: 'kn-IN' | 'en-IN'): boolean {
  if (!('speechSynthesis' in window)) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}
