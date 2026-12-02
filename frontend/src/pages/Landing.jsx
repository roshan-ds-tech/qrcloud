import Navbar from "../sections/Navbar";
import Hero from "../sections/Hero";
import Types from "../sections/Types";
import HowItWorks from "../sections/HowItWorks";
import Privacy from "../sections/Privacy";
import Specs from "../sections/Specs";
import Faq from "../sections/Faq";
import { Cta, Footer } from "../sections/Closing";

export default function Landing() {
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
