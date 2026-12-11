import { useState } from "react";
import { router } from "expo-router";
import { useAuth } from "./provider";
import { Avatar, Button, Card, Row, Txt } from "../ui/primitives";
import { useTheme } from "../ui/preferences";
import { View } from "react-native";
export function AccountSummary() {
  const { account, signOut } = useAuth();
  const { colors: c } = useTheme();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const { user, profile } = account;
  return (
    <>
      <Row>
        <Avatar name={user.full_name} uri={user.avatar_url} size={70} />
        <View style={{ flex: 1, gap: 5 }}>
          <Txt size={28} weight="heading" translate={false}>
            {user.full_name}
          </Txt>
          <Txt color={c.muted} translate={false}>
            {user.email}
          </Txt>
          <Txt weight="bold" translate={false}>
            {user.reg_no}
          </Txt>
        </View>
      </Row>
      {!!profile && (
        <Card>
          <Txt translate={false}>
            {profile.branch} · {profile.school}
          </Txt>
          <Txt translate={false}>
            {profile.hostel_block} · {profile.room_no}
          </Txt>
          <Txt>Semester {profile.semester_index}</Txt>
        </Card>
      )}
      <Button
        label="Edit campus details"
        variant="secondary"
        onPress={() =>
          router.push({ pathname: "/login", params: { edit: "1" } })
        }
      />
      {!!error && <Txt color={c.red}>{error}</Txt>}
      <Button
        label={busy ? "Signing out…" : "Sign out"}
        variant="secondary"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError("");
          void signOut()
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
        }}
      />
      <Txt size={12} color={c.muted}>
        Your Google identity is connected. Campus features currently use the
        local demo.
      </Txt>
    </>
  );
}
