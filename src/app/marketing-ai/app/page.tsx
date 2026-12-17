import type { Metadata } from "next";
import { MarketingWorkspace } from "@/components/marketing-workspace";

export const metadata: Metadata = { title: "Marketing AI Workspace", description: "Create and organize bilingual marketing drafts." };
export const dynamic = "force-dynamic";
export default function Page() { return <MarketingWorkspace />; }
