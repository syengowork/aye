'use client';

import { useEffect } from 'react';
import { TOPAS_DATA } from '@/lib/topas/config';
import { getHomepageHtml } from '@/lib/topas/homepageHtml';
import { startTopas } from '@/lib/topas/boot';

const HOMEPAGE_HTML = getHomepageHtml();
const TOPAS_DATA_JSON = JSON.stringify(TOPAS_DATA);

export default function TopasHome() {
  useEffect(() => {
    void startTopas();
  }, []);

  return (
    <>
      <div
        style={{ display: 'contents' }}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: HOMEPAGE_HTML }}
      />
      <script
        id="emg-topas-data"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: TOPAS_DATA_JSON }}
      />
    </>
  );
}