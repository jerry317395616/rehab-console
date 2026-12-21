import { request } from '@umijs/max';
import { useEffect, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';

export type State<T> = 'loading' | 'failed' | 'denied' | 'expired' | T;

export function useRead<T extends object>(method: string, filter?: object) {
  const [state, setState] = useState<State<T>>('loading');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<{ message: T }>(`/api/method/rehab.${method}`, {
      method: 'GET',
      params: filter,
      skipErrorHandler: true,
      signal: controller.signal,
    })
      .then(({ message }) => {
        if (!controller.signal.aborted)
          setState(message && typeof message === 'object' ? message : 'failed');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const status = statusOf(error);
        if (status === 401) {
          setState('expired');
          window.dispatchEvent(new Event('rehab:session-expired'));
        } else setState(status === 403 ? 'denied' : 'failed');
      });
    return () => controller.abort();
  }, [method, filter, revision]);
  function retry() {
    setState('loading');
    setRevision((v) => v + 1);
  }
  return { state, retry };
}
