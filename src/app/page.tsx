import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export default function Home() {
  redirect(getSessionUser() ? "/dashboard" : "/login");
}
