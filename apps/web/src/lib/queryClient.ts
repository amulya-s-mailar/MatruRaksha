import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000, networkMode: 'always' },
    mutations: { networkMode: 'always' },
  },
});

/** All reads of on-device data use keys starting with 'local'. */
export const invalidateLocal = () => queryClient.invalidateQueries({ queryKey: ['local'] });
