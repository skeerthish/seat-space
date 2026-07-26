import type { Metadata } from "next";
import SeatSpaceApp from "./seat-space-app";

export const metadata: Metadata = {
  title: "SeatSpace · UWA",
  description: "Find colleagues and reserve the right seat across UWA workplaces.",
};

export default function Home() {
  return <SeatSpaceApp />;
}
