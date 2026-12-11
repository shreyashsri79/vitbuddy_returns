import { AuthError } from "../auth/api";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { authConfig, googleConfigured } from "../auth/config";
import GoogleButton from "../auth/GoogleButton";
import { useAuth } from "../auth/provider";
import { CampusProfile } from "../auth/types";
import {
  Avatar,
  Button,
  Card,
  Chips,
  Eyebrow,
  Field,
  Page,
  Row,
  Txt,
} from "../ui/primitives";
import { useTheme } from "../ui/preferences";
const emptyProfile: CampusProfile = {
  branch: "",
  school: "",
  hostel_block: "",
  room_no: "",
  semester_index: 1,
  mess_type: "veg",
  mess_caterer: null,
};
export default function Login() {
  const auth = useAuth();
  const { colors: c } = useTheme();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [registration, setRegistration] = useState("");
  if (!auth.enabled) return <Redirect href="/onboarding" />;
  if (auth.account?.profile && edit !== "1") return <Redirect href="/" />;
  async function exchange(credential: string, reg?: string) {
    setError("");
    setBusy(true);
    try {
      await auth.signIn(credential, reg);
    } catch (e) {
      if (e instanceof AuthError && e.status === 401) auth.cancelPending();
      setError(
        e instanceof Error ? e.message : "Sign-in could not finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <View
        style={{
          width: "100%",
          maxWidth: 500,
          alignSelf: "center",
          gap: 22,
          paddingTop: 24,
        }}
      >
        <Eyebrow>VIT BHOPAL · YOUR CAMPUS ACCOUNT</Eyebrow>
        {auth.account ? (
          <>
            <Txt size={36} weight="heading">
              Make it your campus.
            </Txt>
            <Identity
              name={auth.account.user.full_name}
              email={auth.account.user.email}
              photo={auth.account.user.avatar_url}
              reg={auth.account.user.reg_no}
            />
            <Txt color={c.muted}>
              Your name, email, photo and registration number are ready. Confirm
              your campus details to finish.
            </Txt>
            <CampusForm
              initial={auth.account.profile ?? emptyProfile}
              onSave={auth.saveProfile}
            />
            <Button
              label="Use a different Google account"
              variant="ghost"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                setError("");
                void auth
                  .signOut()
                  .catch((e: Error) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            />
          </>
        ) : auth.pending ? (
          <>
            <Txt size={36} weight="heading">
              One last detail.
            </Txt>
            <Identity
              name={auth.pending.profile.full_name}
              email={auth.pending.profile.email}
              photo={auth.pending.profile.avatar_url}
            />
            <Txt color={c.muted}>
              We couldn’t find a registration number at the end of your email.
              Enter it to finish signing in.
            </Txt>
            <Field
              label="Registration number"
              value={registration}
              onChangeText={setRegistration}
              placeholder="22BCE10045"
            />
            <Button
              label={busy ? "Signing in…" : "Continue"}
              disabled={busy}
              onPress={() =>
                void exchange(
                  auth.pending!.credential,
                  registration.trim().toUpperCase(),
                )
              }
            />
            <Button
              label="Use a different account"
              variant="ghost"
              disabled={busy}
              onPress={auth.cancelPending}
            />
          </>
        ) : (
          <>
            <Txt
              size={42}
              weight="heading"
              style={{ lineHeight: 48, letterSpacing: -1.2 }}
            >
              One account.{"\n"}Your whole campus.
            </Txt>
            <Txt size={16} color={c.muted}>
              Continue with your university Google account. Your name, photo and
              campus email come with you.
            </Txt>
            <GoogleButton
              onCredential={exchange}
              onError={setError}
              disabled={busy}
            />
            {busy && (
              <Txt color={c.muted}>Verifying your university account…</Txt>
            )}
            <Txt size={13} weight="bold">
              Only @vitbhopal.ac.in accounts can sign in.
            </Txt>
            <Txt size={13} color={c.muted}>
              We use your basic Google profile. No access to your emails, Drive
              files or contacts.
            </Txt>
            {!googleConfigured && (
              <Txt color={c.muted}>
                Google sign-in is being set up. Please try again later.
              </Txt>
            )}
            {!!auth.connectionError && (
              <>
                <Txt color={c.red}>{auth.connectionError}</Txt>
                <Button
                  label="Retry connection"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    setBusy(true);
                    setError("");
                    void auth
                      .retry()
                      .catch((e: Error) => setError(e.message))
                      .finally(() => setBusy(false));
                  }}
                />
              </>
            )}
          </>
        )}
        {!!error && <Txt color={c.red}>{error}</Txt>}
        {!authConfig.enabled && (
          <Button
            label="Explore the demo"
            variant="ghost"
            onPress={() => router.replace("/")}
          />
        )}
      </View>
    </Page>
  );
}
function Identity({
  name,
  email,
  photo,
  reg,
}: {
  name: string;
  email: string;
  photo: string | null;
  reg?: string;
}) {
  const { colors: c } = useTheme();
  return (
    <Row>
      <Avatar name={name} uri={photo} size={58} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt weight="bold" translate={false}>
          {name}
        </Txt>
        <Txt size={13} color={c.muted} translate={false}>
          {email}
        </Txt>
        {!!reg && (
          <Txt size={13} weight="bold" translate={false}>
            {reg}
          </Txt>
        )}
      </View>
    </Row>
  );
}
function CampusForm({
  initial,
  onSave,
}: {
  initial: CampusProfile;
  onSave: (profile: CampusProfile) => Promise<void>;
}) {
  const { colors: c } = useTheme();
  const [profile, setProfile] = useState(initial);
  const [semester, setSemester] = useState(String(initial.semester_index));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = (key: keyof CampusProfile, value: string) =>
    setProfile((p) => ({ ...p, [key]: value }));
  async function save() {
    const index = Number(semester);
    if (
      ![
        profile.branch,
        profile.school,
        profile.hostel_block,
        profile.room_no,
      ].every((s) => s.trim()) ||
      !Number.isInteger(index) ||
      index < 1 ||
      index > 12
    ) {
      setError(
        "Complete your campus details and choose a semester from 1 to 12.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...profile,
        branch: profile.branch.trim(),
        school: profile.school.trim(),
        hostel_block: profile.hostel_block.trim(),
        room_no: profile.room_no.trim(),
        semester_index: index,
      });
      router.replace("/");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Your campus details could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Field
        label="Branch"
        value={profile.branch}
        onChangeText={(v) => change("branch", v)}
        placeholder="e.g. Computer Science"
      />
      <Field
        label="School"
        value={profile.school}
        onChangeText={(v) => change("school", v)}
        placeholder="e.g. SCOPE"
      />
      <Row>
        <View style={{ flex: 1 }}>
          <Field
            label="Hostel block"
            value={profile.hostel_block}
            onChangeText={(v) => change("hostel_block", v)}
            placeholder="e.g. Block 1"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Room number"
            value={profile.room_no}
            onChangeText={(v) => change("room_no", v)}
            placeholder="e.g. 304"
          />
        </View>
      </Row>
      <Field
        label="Semester"
        value={semester}
        onChangeText={setSemester}
        keyboardType="numeric"
        placeholder="1–12"
      />
      <Txt weight="bold">Mess type</Txt>
      <Chips
        options={["Vegetarian", "Non-vegetarian", "Special"]}
        value={
          { veg: "Vegetarian", non_veg: "Non-vegetarian", special: "Special" }[
            profile.mess_type
          ]
        }
        onChange={(value) =>
          setProfile((p) => ({
            ...p,
            mess_type:
              value === "Vegetarian"
                ? "veg"
                : value === "Non-vegetarian"
                  ? "non_veg"
                  : "special",
          }))
        }
      />
      <Txt weight="bold">Mess caterer</Txt>
      <Chips
        options={[
          "Not selected",
          "Mayuri boys",
          "Mayuri girls",
          "CRCL boys",
          "CRCL girls",
        ]}
        value={
          profile.mess_caterer
            ? ({
                mayuri_boys: "Mayuri boys",
                mayuri_girls: "Mayuri girls",
                crcl_boys: "CRCL boys",
                crcl_girls: "CRCL girls",
              }[profile.mess_caterer] ?? "Not selected")
            : "Not selected"
        }
        onChange={(value) =>
          setProfile((p) => ({
            ...p,
            mess_caterer:
              value === "Not selected"
                ? null
                : value.toLowerCase().replace(" ", "_"),
          }))
        }
      />
      {!!error && <Txt color={c.red}>{error}</Txt>}
      <Button
        label={busy ? "Saving…" : "Save campus details"}
        disabled={busy}
        onPress={() => void save()}
      />
    </Card>
  );
}
