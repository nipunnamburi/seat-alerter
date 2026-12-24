import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "BookMyShow Theatres Directory — Seat Alerter Hyderabad",
  description:
    "Browse Hyderabad theatres on BookMyShow and subscribe to zero-login email alerts when new movie showtimes open.",
};

export default function BookMyShowTheatresLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
