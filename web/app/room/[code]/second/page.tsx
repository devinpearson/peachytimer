import type { Metadata } from "next";
import SecondTimerPanel from "@/components/SecondTimerPanel";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return { title: `Second timer · Room ${code.toUpperCase()} · Peachy Timer` };
}

export default async function SecondTimerPage({ params }: Props) {
  const { code } = await params;
  return <SecondTimerPanel code={code.toUpperCase()} />;
}
