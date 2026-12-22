import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Заявки на участь' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
