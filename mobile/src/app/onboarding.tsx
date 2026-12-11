import { router } from "expo-router";
import { ArrowRight, Check, Mail } from "lucide-react-native";
import { useState } from "react";
import { Image, View } from "react-native";
import { useStore } from "../data/store";
import { openDetail } from "../ui/shell";
import {
  Button,
  Card,
  Chips,
  Eyebrow,
  Field,
  Page,
  Tag,
  Txt,
} from "../ui/primitives";
import { useTheme } from "../ui/preferences";
export default function Onboarding() {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(state.profile.full_name);
  const [email, setEmail] = useState(
    `demo.${state.profile.reg_no.toLowerCase()}@vitbhopal.ac.in`,
  );
  const [reg, setReg] = useState(state.profile.reg_no);
  const [code, setCode] = useState("123456");
  const [residence, setResidence] = useState(state.profile.residence_type);
  const [hostel, setHostel] = useState(state.profile.hostel_block);
  const [room, setRoom] = useState(state.profile.room_no);
  const [error, setError] = useState("");
  function next() {
    setError("");
    if (
      step === 1 &&
      (!name.trim() ||
        !/^[^\s@]+@vitbhopal\.ac\.in$/i.test(email) ||
        !/^\d{2}[A-Z]{3}\d{5}$/.test(reg.trim().toUpperCase()))
    ) {
      setError(
        "Add your name, a @vitbhopal.ac.in email, and a registration number such as 22BCE10045.",
      );
      return;
    }
    if (step === 2 && code !== "123456") {
      setError("For this local preview, enter 123456. No email is sent.");
      return;
    }
    if (step === 3) {
      if (residence === "hosteler" && !room.trim()) {
        setError("Add your room number to finish your demo profile.");
        return;
      }
      dispatch({
        type: "profile",
        profile: {
          ...state.profile,
          full_name: name.trim(),
          email: email.trim().toLowerCase(),
          reg_no: reg.trim().toUpperCase(),
          residence_type: residence,
          hostel_block: residence === "hosteler" ? hostel : "",
          room_no: residence === "hosteler" ? room.trim() : "",
        },
      });
      dispatch({ type: "onboard", value: true });
      router.replace("/");
      return;
    }
    setStep((x) => x + 1);
  }
  return (
    <Page>
      <View
        style={{ width: "100%", maxWidth: 520, alignSelf: "center", gap: 24 }}
      >
        <Tag bg={c.yellow} color={c.warningInk}>
          ONBOARDING PREVIEW · NO ACCOUNT IS CREATED
        </Tag>
        <Button
          label="Appearance & language"
          variant="secondary"
          onPress={() => openDetail("settings")}
        />
        {step === 0 ? (
          <>
            <View
              style={{
                backgroundColor: c.surface,
                borderRadius: 14,
                alignItems: "center",
                overflow: "hidden",
              }}
            >
              <Image
                source={require("../../assets/images/vit-bhopal.jpg")}
                style={{ width: "100%", height: 220 }}
                resizeMode="cover"
              />
            </View>
            <Eyebrow>YOUR CAMPUS, A LITTLE CLOSER</Eyebrow>
            <Txt
              size={44}
              weight="heading"
              style={{ letterSpacing: -1.8, lineHeight: 48 }}
            >
              Less figuring out.{"\n"}More living it.
            </Txt>
            <Txt color={c.muted} size={16}>
              The people, the plans, the everyday things. A buddy for all of it.
            </Txt>
          </>
        ) : (
          <>
            <Eyebrow>STEP {step} OF 3</Eyebrow>
            <Txt size={34} weight="heading">
              {step === 1
                ? "Let’s put a name to that face."
                : step === 2
                  ? "A little campus check."
                  : "Make yourself at home."}
            </Txt>
            <Card>
              {step === 1 ? (
                <>
                  <Field
                    label="Full name"
                    value={name}
                    onChangeText={setName}
                    placeholder="What should we call you?"
                  />
                  <Field
                    label="University email"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    placeholder="you@vitbhopal.ac.in"
                  />
                  <Field
                    label="Registration number"
                    value={reg}
                    onChangeText={setReg}
                    placeholder="22BCE10045"
                  />
                </>
              ) : step === 2 ? (
                <>
                  <Mail color={c.orange} size={32} />
                  <Txt color={c.muted}>
                    In the connected app, an email code verifies your campus
                    account. Here, use the demo code 123456.
                  </Txt>
                  <Field
                    label="Demo verification code"
                    value={code}
                    onChangeText={setCode}
                    keyboardType="numeric"
                    placeholder="123456"
                  />
                </>
              ) : (
                <>
                  <Txt weight="bold">Campus life</Txt>
                  <Chips
                    options={["Hosteler", "Day scholar"]}
                    value={
                      residence === "day_scholar" ? "Day scholar" : "Hosteler"
                    }
                    onChange={(value) => {
                      setResidence(
                        value === "Day scholar" ? "day_scholar" : "hosteler",
                      );
                      setError("");
                    }}
                  />
                  {residence === "hosteler" && (
                    <>
                      <Txt weight="bold">Your hostel</Txt>
                      <Chips
                        options={[
                          "Block 1",
                          "Block 2",
                          "Block 3",
                          "Block 4",
                          "Girls hostel",
                        ]}
                        value={hostel}
                        onChange={setHostel}
                      />
                      <Field
                        label="Room number"
                        value={room}
                        onChangeText={setRoom}
                        placeholder="e.g. 304"
                      />
                    </>
                  )}
                </>
              )}
            </Card>
          </>
        )}
        {!!error && (
          <Txt color={c.red} size={13}>
            {error}
          </Txt>
        )}
        <Button
          label={
            step === 0
              ? "Meet your campus buddy"
              : step === 3
                ? "Make it my campus"
                : "Continue"
          }
          icon={step === 3 ? Check : ArrowRight}
          onPress={next}
        />
        {step > 0 && (
          <Button
            label="Previous step"
            variant="secondary"
            onPress={() => {
              setStep((s) => s - 1);
              setError("");
            }}
          />
        )}
        <Button
          label="Explore the demo"
          variant="ghost"
          onPress={() => router.replace("/")}
        />
      </View>
    </Page>
  );
}
