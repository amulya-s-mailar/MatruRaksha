import type { PullableEntity } from '@matruraksha/shared';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../lib/auth/session';
import { getRecord, listRecords, type ListOptions, type LocalRecord } from '../lib/store/records';

/** Reactive read of on-device records (invalidated after every local write and sync). */
export function useLocalList<T>(entity: PullableEntity, opts: ListOptions = {}, enabled = true) {
  return useQuery({
    queryKey: ['local', entity, opts],
    queryFn: () => listRecords<T>(entity, opts),
    enabled,
  });
}

export function useLocalRecord<T>(entity: PullableEntity, id: string | null | undefined) {
  return useQuery({
    queryKey: ['local', entity, 'one', id],
    queryFn: async (): Promise<LocalRecord<T> | null> => (id ? getRecord<T>(entity, id) : null),
    enabled: !!id,
  });
}

export const useMyPatientId = () => useSession((s) => s.user?.patientId ?? null);
