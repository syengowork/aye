import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { CustomEase } from 'gsap/CustomEase';
import Lenis from 'lenis';

declare global {
  interface Window {
    gsap: typeof gsap;
    ScrollTrigger: typeof ScrollTrigger;
    SplitText: typeof SplitText;
    CustomEase: typeof CustomEase;
    Lenis: typeof Lenis;
    __topasBooted?: boolean;
  }
}

export async function startTopas() {
  if (typeof window === 'undefined' || window.__topasBooted) return;
  window.__topasBooted = true;

  window.gsap = gsap;
  window.ScrollTrigger = ScrollTrigger;
  window.SplitText = SplitText;
  window.CustomEase = CustomEase;
  window.Lenis = Lenis;

  const { boot } = await import('@/lib/topas/app');
  await boot();
}