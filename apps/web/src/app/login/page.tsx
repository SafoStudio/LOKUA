import { Access } from '@/modules/account/access';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Вхід' };

export default function Page() {
  return <Access mode="login" />;
}
