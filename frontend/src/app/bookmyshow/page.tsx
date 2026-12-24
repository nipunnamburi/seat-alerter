import type { Metadata } from "next";
import { SeatAlerterPage } from "@/frontend/components/SeatAlerterPage";

export const metadata: Metadata = {
  title: "BookMyShow Hyderabad — Seat Alerter",
  description:
    "Get instant email alerts the moment BookMyShow theatres in Hyderabad open bookings for upcoming and running movies.",
};

export default function BookMyShowPage() {
  return <SeatAlerterPage platform="bookmyshow" />;
}
