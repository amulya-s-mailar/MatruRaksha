import type { DeliveryStatus } from './constants';
import { osmLink } from './geo';

export interface SosMessageInput {
  patientCode: string;
  patientName: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  triggeredAt: string | Date;
  ashaCode?: string | null;
}

function formatIst(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  // Fixed IST offset (+05:30) so the text is identical on every device and the server.
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(ist.getUTCDate())}-${p(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()} ${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())} IST`;
}

/**
 * Builds the SOS SMS / push text.
 * Deliberately contains NO medical information (no symptoms, risk level or history) —
 * only what a responder needs to reach the patient.
 */
export function buildSosMessage(i: SosMessageInput): string {
  const hasLocation = typeof i.latitude === 'number' && typeof i.longitude === 'number';
  const lines = [
    'MATRURAKSHA EMERGENCY SOS',
    `Patient ID: ${i.patientCode}`,
    `Patient Name: ${i.patientName}`,
    'Emergency: Assistance Requested',
    hasLocation
      ? `Location: ${i.latitude!.toFixed(5)}, ${i.longitude!.toFixed(5)}${i.accuracyMeters ? ` (+/-${Math.round(i.accuracyMeters)}m)` : ''}`
      : 'Location: Not available',
  ];
  if (hasLocation) lines.push(`Map: ${osmLink(i.latitude!, i.longitude!)}`);
  lines.push(`Time: ${formatIst(i.triggeredAt)}`);
  lines.push(`Assigned ASHA: ${i.ashaCode ?? 'Not assigned'}`);
  lines.push('Please contact the patient immediately. If unreachable call 108.');
  return lines.join('\n');
}

const RANK: Record<DeliveryStatus, number> = {
  FAILED: 0,
  QUEUED: 1,
  ATTEMPTED: 2,
  SENT_TO_PROVIDER: 3,
  DELIVERED: 4,
};

/**
 * Aggregate status for a channel: the furthest any attempt got.
 * Returns 'NONE' when there were no attempts on that channel.
 */
export function aggregateDeliveryStatus(statuses: DeliveryStatus[]): DeliveryStatus | 'NONE' {
  if (statuses.length === 0) return 'NONE';
  return statuses.reduce((best, s) => (RANK[s] > RANK[best] ? s : best), 'FAILED' as DeliveryStatus);
}

/**
 * Status transition guard: never move backwards (e.g. a late "sent" callback after "delivered").
 * A FAILED attempt may be superseded by a retry; a failure report always wins unless already DELIVERED.
 */
export function nextDeliveryStatus(current: DeliveryStatus, incoming: DeliveryStatus): DeliveryStatus {
  if (current === 'DELIVERED') return current;
  if (incoming === 'FAILED') return 'FAILED';
  if (current === 'FAILED') return incoming;
  return RANK[incoming] >= RANK[current] ? incoming : current;
}
