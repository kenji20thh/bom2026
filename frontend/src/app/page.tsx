import { redirect } from "next/navigation";

// The site is just Teams, Players, Standings and the admin console: land on the standings.
export default function HomePage() {
  redirect("/standings");
}
