import type { Metadata } from "next";
import InkwellApp from "@/components/InkwellApp";
import { RegisterSW } from "@/components/site/RegisterSW";

export const metadata: Metadata = {
  title: "Your journal",
  robots: { index: false },
};

export default function AppPage() {
  return (
    <>
      <InkwellApp />
      <RegisterSW />
    </>
  );
}
