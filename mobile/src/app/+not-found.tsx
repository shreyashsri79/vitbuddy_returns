import { router } from "expo-router";
import { Button, Empty, Page } from "../ui/primitives";
export default function NotFound() {
  return (
    <Page>
      <Empty
        title="A little off the campus map."
        body="This page doesn’t exist. Let’s get you back to your day."
        action={
          <Button label="Back to Today" onPress={() => router.replace("/")} />
        }
      />
    </Page>
  );
}
