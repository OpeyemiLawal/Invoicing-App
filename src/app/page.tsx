import { redirect } from "next/navigation";

import { HOME_ROUTE } from "@/lib/routes";

/** "/" has no content of its own. src/proxy.ts sends signed-out users to /sign-in. */
export default function RootPage() {
  redirect(HOME_ROUTE);
}
