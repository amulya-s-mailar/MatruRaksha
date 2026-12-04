import { Mic, Play, Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner, Button, Card, Textarea, cx } from '../../components/ui';
import { VOICE_QUESTIONS } from '../../components/symptoms';
import { useT } from '../../i18n';
import { audioUrl, saveAudio, startRecording, type Recorder } from '../../lib/audio';
import { listenOnce, parseYesNo, speak, speechAvailable } from '../../lib/speech';

export interface VoiceAnswer {
  answer: boolean | null;
  transcript: string;
}

/**
 * Voice check-in: each question can be read aloud, answered by recording (saved on this phone only),
 * and/or speech-to-text. Speech results are only SUGGESTIONS — the person must tap Yes/No to confirm.
 */
export function VoiceCheckin({ ownerId, answers, onChange }: { ownerId: string; answers: Record<string, VoiceAnswer>; onChange: (key: string, a: VoiceAnswer) => void }) {
  const { t, lang } = useT();
  const [i, setI] = useState(0);
  const [stt, setStt] = useState(false);
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const q = VOICE_QUESTIONS[i]!;
  const a = answers[q.key] ?? { answer: null, transcript: '' };
  const locale = lang === 'kn' ? 'kn-IN' : 'en-IN';
  const question = t(`voice.q.${q.key}`);

  useEffect(() => void speechAvailable().then(setStt), []);
  useEffect(() => {
    setPlayUrl(null);
    void audioUrl(ownerId, q.key).then(setPlayUrl);
  }, [ownerId, q.key]);

  const record = async () => {
    setNote(null);
    if (recorder) {
      const blob = await recorder.stop();
      setRecorder(null);
      await saveAudio(ownerId, q.key, blob);
      setPlayUrl(await audioUrl(ownerId, q.key));
      setNote(t('voice.audioSaved'));
      return;
    }
    try {
      setRecorder(await startRecording());
    } catch {
      setNote(t('voice.micDenied'));
    }
  };

  const listen = async () => {
    setNote(null);
    setListening(true);
    try {
      const text = await listenOnce(locale);
      onChange(q.key, { answer: a.answer, transcript: text });
      const guess = parseYesNo(text);
      if (guess !== null) setNote(`${t('voice.heard', { text })} → ${guess ? t('common.yes') : t('common.no')}?`);
      else setNote(t('voice.heard', { text }));
    } catch (e) {
      setNote(e instanceof Error && e.message === 'denied' ? t('voice.micDenied') : t('voice.speechUnavailable'));
    } finally {
      setListening(false);
    }
  };

  return (
    <Card className="space-y-4">
      <p className="text-sm font-semibold text-muted">{t('voice.question', { n: i + 1, total: VOICE_QUESTIONS.length })}</p>
      <div className="flex items-start gap-3">
        <h2 className="flex-1 text-xl font-bold leading-snug">{question}</h2>
        {'speechSynthesis' in window && (
          <button onClick={() => speak(question, locale)} className="rounded-xl bg-brand-50 p-3 text-brand-800" aria-label={t('voice.speakQuestion')}>
            <Volume2 className="size-6" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant={recorder ? 'danger' : 'secondary'} onClick={() => void record()}>
          {recorder ? <Square className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />} {recorder ? t('voice.stop') : t('voice.record')}
        </Button>
        <Button variant="outline" disabled={!playUrl} onClick={() => playUrl && void new Audio(playUrl).play()}>
          <Play className="size-5" aria-hidden /> {t('voice.play')}
        </Button>
      </div>
      {recorder && <p className="text-center font-semibold text-red-700" aria-live="polite">● {t('voice.recording')}</p>}
      {stt && (
        <Button block variant="outline" loading={listening} onClick={() => void listen()}>
          <Mic className="size-5" aria-hidden /> {listening ? t('voice.listening') : t('checkin.modeVoice')}
        </Button>
      )}
      {note && <Banner>{note}</Banner>}
      {a.transcript !== '' && (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{t('checkin.voiceTranscriptLabel')}</span>
          <Textarea value={a.transcript} onChange={(e) => onChange(q.key, { ...a, transcript: e.target.value })} />
        </label>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold">{t('voice.yourAnswer')}</p>
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((v) => (
            <button key={String(v)} onClick={() => onChange(q.key, { ...a, answer: v })} aria-pressed={a.answer === v}
              className={cx('min-h-14 rounded-xl text-lg font-bold ring-1', a.answer === v ? (v ? 'bg-amber-500 text-white ring-amber-600' : 'bg-emerald-600 text-white ring-emerald-700') : 'bg-white ring-line')}>
              {v ? t('common.yes') : t('common.no')}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-between">
        <Button variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>{t('common.back')}</Button>
        <Button variant="secondary" disabled={i === VOICE_QUESTIONS.length - 1} onClick={() => setI(i + 1)}>{t('common.next')}</Button>
      </div>
      <p className="text-xs text-muted">{t('checkin.voiceUnconfirmed')}</p>
    </Card>
  );
}
