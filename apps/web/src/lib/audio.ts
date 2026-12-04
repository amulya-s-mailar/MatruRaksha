import { db } from './db';
import { nowIso, uuid } from './ids';

export interface Recorder {
  stop: () => Promise<Blob>;
}

/** Records microphone audio locally (works offline). Audio never leaves the device. */
export async function startRecording(): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  return {
    stop: () =>
      new Promise((resolve) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        };
        rec.stop();
      }),
  };
}

const toBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

export async function saveAudio(ownerId: string, question: string, blob: Blob): Promise<string> {
  const id = uuid();
  await db().exec('DELETE FROM audio WHERE owner_id = ? AND question = ?', [ownerId, question]);
  await db().exec('INSERT INTO audio (id, owner_id, question, mime, data_base64, created_at) VALUES (?, ?, ?, ?, ?, ?)', [id, ownerId, question, blob.type, await toBase64(blob), nowIso()]);
  return id;
}

export async function audioUrl(ownerId: string, question: string): Promise<string | null> {
  const rows = await db().query<{ mime: string; data_base64: string }>('SELECT mime, data_base64 FROM audio WHERE owner_id = ? AND question = ?', [ownerId, question]);
  if (!rows[0]) return null;
  return `data:${rows[0].mime};base64,${rows[0].data_base64}`;
}
