'use server';
import { z } from 'zod';
import { getPublicEvents } from './feed';

export async function loadMoreEvents(cursor: string) {
  return getPublicEvents('CATALOG', z.string().min(1).max(512).parse(cursor));
}
