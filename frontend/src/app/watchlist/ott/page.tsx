import type { Metadata } from "next";
import { OttTracker } from "@/frontend/components/ott/OttTracker";
export const metadata: Metadata = {title:"OTT Tracker | Seat Alerter"};
export default function OttPage() { return <OttTracker/>; }
