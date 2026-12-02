import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import Navbar from "../sections/Navbar";
import Hero from "../sections/Hero";
import Types from "../sections/Types";
import HowItWorks from "../sections/HowItWorks";
import Privacy from "../sections/Privacy";
import Specs from "../sections/Specs";
import Faq from "../sections/Faq";
import { Cta, Footer } from "../sections/Closing";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Inertial smooth scrolling for the landing page, driven by GSAP's ticker so the
 *  scroll-triggered animations stay in sync. Off when the user prefers less motion;
 *  touch devices keep their native scrolling. */
function useSmoothScroll() {
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.11, anchors: { offset: -88 } });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);
}

export default function Landing() {
  useSmoothScroll();
  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <Types />
        <HowItWorks />
        <Privacy />
        <Specs />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
