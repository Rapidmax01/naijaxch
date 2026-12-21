/**
 * Thin route handler — delegates to the API service layer (src/api). No data or
 * business logic here (layering rule). Serves the synthetic equal-weight
 * benchmark series (NGX sample average — a general-information composite, not
 * the licensed NGX All-Share Index; G3). The chart windows/rebases it client-side.
 */

import { NextResponse } from 'next/server';
import { getBenchmarkSeries } from '@/api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const series = await getBenchmarkSeries();
  return NextResponse.json(series);
}
