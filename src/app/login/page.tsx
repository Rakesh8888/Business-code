import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Keep the canonical sign-in experience at the root route while supporting
// bookmarks and external links that use /login.
export default function LoginPage() {
  redirect("/");
}
