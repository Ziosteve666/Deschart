import { useCallback, useEffect, useState } from 'react';
import { request } from './client';

export function useApi<T>(path: string) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    void request<T>(path, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setResult({ path, data }); },
      error => { if (!controller.signal.aborted) setResult({ path, error: error.message }); },
    );
    return () => controller.abort();
  }, [path, revision]);
  return {
    data: result?.path === path ? result.data : undefined,
    error: result?.path === path ? result.error : undefined,
    loading: result?.path !== path,
    reload,
  };
}
