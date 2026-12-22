import { Access } from '@/modules/account/access';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Створити акаунт' };

export default function Page() {
  return <Access mode="register" />;
}
