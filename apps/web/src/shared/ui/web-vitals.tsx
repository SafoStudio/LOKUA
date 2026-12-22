'use client';

import { useReportWebVitals } from 'next/web-vitals';

const report: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  console.info(`[Web Vitals] ${metric.name}`, { value: metric.value, rating: metric.rating });
};

export function WebVitals() {
  useReportWebVitals(report);
  return null;
}
