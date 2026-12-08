// One branch and its pages, at /branch?b=<its name in addresses>.
import { BranchView } from "../parts/lists.tsx";
import { useQuery } from "../parts/nav.tsx";

export default function BranchScreen() {
  const slug = useQuery().get("b") ?? "";
  // Keyed by the branch, so moving from one to another starts the screen afresh.
  return <BranchView key={slug} slug={slug} />;
}
