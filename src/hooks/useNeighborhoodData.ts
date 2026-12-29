import { useEffect, useState } from 'react';
import { repository, type NeighborhoodRepository } from '@/services/repository';
import type { NeighborhoodData } from '@/types/domain';

type Result = { status: 'loading' | 'error' } | { status: 'ready'; data: NeighborhoodData };

export function useNeighborhoodData(source: NeighborhoodRepository = repository) {
  const [result, setResult] = useState<Result>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    source.load(signal).then(
      (data) => {
        if (!signal.aborted) setResult({ status: 'ready', data });
      },
      () => {
        if (!signal.aborted) setResult({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt, source]);

  function retry() {
    setResult({ status: 'loading' });
    setAttempt((value) => value + 1);
  }

  return { result, retry };
}
