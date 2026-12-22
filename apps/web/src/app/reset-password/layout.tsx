import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Відновлення пароля' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
