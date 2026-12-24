import { redirect } from "next/navigation";

export default async function LegacyBuilderRedirect({
  searchParams,
}: {
  searchParams: Promise<{ build?: string; id?: string }>;
}) {
  const params = await searchParams;
  if (params.build) {
    redirect(`/?build=${encodeURIComponent(params.build)}`);
  }
  if (params.id) {
    redirect(`/?id=${encodeURIComponent(params.id)}`);
  }
  redirect("/");
}
