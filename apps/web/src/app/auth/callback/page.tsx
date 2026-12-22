import { Access } from '@/modules/account/access';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Завершення входу' };

export default function Page() {
  return <Access mode="callback" />;
}
