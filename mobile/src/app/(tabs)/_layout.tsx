import { Slot } from "expo-router";
import { Shell } from "../../ui/shell";
export default function TabLayout() {
  return (
    <Shell>
      <Slot />
    </Shell>
  );
}
