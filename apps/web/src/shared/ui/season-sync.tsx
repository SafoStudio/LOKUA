'use client';
import { useEffect } from 'react';
import { watchSeason } from '../styles/season';

export function SeasonSync() {
  useEffect(
    () =>
      watchSeason((season) => {
        document.documentElement.dataset.season = season;
      }),
    []
  );
  return null;
}
