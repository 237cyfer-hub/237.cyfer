import type { Metadata } from "next";
import { FlowWorkspace } from "@/components/flow-workspace";

export const metadata: Metadata = { title: "CYFER Flow Workspace", description: "Build, run, and monitor your CYFER Flow automations." };
export default function Page() { return <FlowWorkspace />; }
