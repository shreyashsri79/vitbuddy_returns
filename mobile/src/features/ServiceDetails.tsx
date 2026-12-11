import { useAuth } from "../auth/provider";
import { AccountSummary } from "../auth/AccountSummary";
import { router } from "expo-router";
import { ArrowRight, Bell, Check, MapPin, QrCode } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import faculty from "../data/faculty.json";
import { events, vendors } from "../data/fixtures";
import { useStore } from "../data/store";
import { useMaterials } from "./study/Resources";
import {
  Avatar,
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  Field,
  Row,
  SearchField,
  Tag,
  Txt,
} from "../ui/primitives";
import { Brand, openDetail } from "../ui/shell";
import { useTheme } from "../ui/preferences";
export function Faculty() {
  const { colors: c } = useTheme();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const matches = faculty.filter((f) =>
    `${f.name} ${f.cabin}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Eyebrow>FIND THE RIGHT DOOR</Eyebrow>
      <Txt size={34} weight="heading">
        Less wandering. More finding.
      </Txt>
      <SearchField
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(20);
        }}
        placeholder="Search faculty name or cabin"
      />
      <Txt color={c.muted} size={12}>
        {matches.length} faculty records · Historical directory from your
        original repository. Verify cabin details on campus.
      </Txt>
      {matches.slice(0, limit).map((person) => (
        <Card key={person.id}>
          <Row>
            <Avatar
              name={person.name.replace(/Dr\.?\s*/i, "")}
              size={42}
              color={c.lilac}
            />
            <View style={{ flex: 1 }}>
              <Txt size={17} weight="heading" translate={false}>
                {person.name}
              </Txt>
              <Row>
                <MapPin size={13} color={c.muted} />
                <Txt size={12} color={c.muted}>
                  Cabin {person.cabin}
                </Txt>
              </Row>
            </View>
            <Tag bg={c.paper} color={c.muted}>
              REFERENCE
            </Tag>
          </Row>
        </Card>
      ))}
      {matches.length > limit && (
        <Button
          label="Show more faculty"
          variant="secondary"
          onPress={() => setLimit((x) => x + 20)}
        />
      )}
      {!matches.length && (
        <Empty
          title="No matching doors yet."
          body="Try another name or a cabin number, like G-02."
        />
      )}
    </>
  );
}
export function LostFound() {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("All");
  const items = state.lost_found.filter(
    (x) =>
      !x.resolved &&
      (kind === "All" || x.kind === kind.toLowerCase()) &&
      `${x.title} ${x.location}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Eyebrow>A LITTLE HELP FINDING HOME</Eyebrow>
      <Txt size={34} weight="heading">
        Lost it? Found it? Let’s connect.
      </Txt>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="Search items or places"
      />
      <Button
        label="Report an item"
        variant="secondary"
        onPress={() => openDetail("new-lost")}
      />
      <Chips
        options={["All", "Lost", "Found"]}
        value={kind}
        onChange={setKind}
      />
      {items.map((item) => (
        <Card key={item.id}>
          <Tag
            bg={item.kind === "found" ? c.sage : c.peach}
            color={item.kind === "found" ? c.green : c.orange}
          >
            {item.kind.toUpperCase()}
          </Tag>
          <Txt size={23} weight="heading" translate={false}>
            {item.title}
          </Txt>
          <Row>
            <MapPin size={14} color={c.muted} />
            <Txt size={12} color={c.muted} translate={false}>
              {item.location}
            </Txt>
          </Row>
          <Txt color={c.muted} translate={false}>
            {item.description}
          </Txt>
          {item.owned ? (
            <Button
              label="Mark as resolved"
              variant="secondary"
              onPress={() => dispatch({ type: "resolveLost", id: item.id })}
            />
          ) : (
            <Button
              label={`Contact ${item.author.split(" ")[0]}`}
              variant="secondary"
              onPress={() => openDetail("chat", item.id)}
            />
          )}
        </Card>
      ))}
      {!items.length && (
        <Empty
          title="Nothing matching that description."
          body="Try a different keyword or switch between Lost and Found."
        />
      )}
    </>
  );
}
export function Profile() {
  const { account } = useAuth();
  return account ? <AccountSummary /> : <DemoProfile />;
}
function DemoProfile() {
  const { colors: c } = useTheme();
  const { state, dispatch, toast } = useStore();
  const [profile, setProfile] = useState(state.profile);
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const save = () => {
    if (
      !profile.full_name.trim() ||
      (profile.residence_type === "hosteler" &&
        (!profile.hostel_block.trim() || !profile.room_no.trim()))
    ) {
      setError(
        profile.residence_type === "day_scholar"
          ? "Add your name."
          : "Add your name, hostel block, and room number.",
      );
      return;
    }
    dispatch({
      type: "profile",
      profile: {
        ...profile,
        full_name: profile.full_name.trim(),
        hostel_block:
          profile.residence_type === "hosteler"
            ? profile.hostel_block.trim()
            : "",
        room_no:
          profile.residence_type === "hosteler" ? profile.room_no.trim() : "",
      },
    });
    setError("");
    toast("Your demo profile is saved.");
  };
  return (
    <>
      <Button
        label="Sign in with Google"
        variant="secondary"
        onPress={() => router.push("/login")}
      />
      <Row>
        <Avatar name={profile.full_name || "You"} size={70} color={c.peach} />
        <View style={{ flex: 1 }}>
          <Txt size={30} weight="heading">
            Your little corner.
          </Txt>
          <Txt color={c.muted} size={13}>
            {profile.reg_no} · Demo student
          </Txt>
        </View>
      </Row>
      <Card>
        <Field
          label="Your name"
          value={profile.full_name}
          onChangeText={(full_name) => setProfile({ ...profile, full_name })}
        />
        <Field
          label="Branch"
          value={profile.branch}
          onChangeText={(branch) => setProfile({ ...profile, branch })}
        />
        <Txt weight="bold">Campus life</Txt>
        <Chips
          options={["Hosteler", "Day scholar"]}
          value={
            profile.residence_type === "day_scholar"
              ? "Day scholar"
              : "Hosteler"
          }
          onChange={(value) => {
            setProfile({
              ...profile,
              residence_type:
                value === "Day scholar" ? "day_scholar" : "hosteler",
            });
            setError("");
          }}
        />
        {profile.residence_type === "hosteler" && (
          <>
            <Row>
              <View style={{ flex: 1 }}>
                <Field
                  label="Hostel block"
                  value={profile.hostel_block}
                  onChangeText={(hostel_block) =>
                    setProfile({ ...profile, hostel_block })
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Room number"
                  value={profile.room_no}
                  onChangeText={(room_no) =>
                    setProfile({ ...profile, room_no })
                  }
                />
              </View>
            </Row>
          </>
        )}
        {!!error && <Txt color={c.red}>{error}</Txt>}
        <Button label="Save profile" icon={Check} onPress={save} />
      </Card>
      <Card>
        <Eyebrow>YOUR CAMPUS COLLECTION</Eyebrow>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt>Saved finds & conversations</Txt>
          <Txt weight="bold">{state.saved.length}</Txt>
        </Row>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt>Event registrations</Txt>
          <Txt weight="bold">{state.registrations.length}</Txt>
        </Row>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt>Trips joined</Txt>
          <Txt weight="bold">{state.joined_trips.length}</Txt>
        </Row>
      </Card>
      <Button
        label="Appearance & language"
        variant="secondary"
        onPress={() => openDetail("settings")}
      />
      <Button
        label="My campus pass"
        variant="secondary"
        onPress={() => openDetail("id")}
      />
      <Button
        label="Notifications"
        variant="secondary"
        onPress={() => openDetail("notifications")}
      />
      <Button
        label="Preview welcome & onboarding"
        variant="secondary"
        onPress={() => router.push("/onboarding")}
      />
      <Button
        label="About this campus buddy"
        variant="secondary"
        onPress={() => openDetail("about")}
      />
      <Button
        label="Reset local demo"
        variant="ghost"
        onPress={() => setConfirmReset(true)}
      />
      {confirmReset && (
        <Card style={{ backgroundColor: c.yellow }}>
          <Txt weight="bold">Start this demo fresh?</Txt>
          <Txt size={13}>
            This removes local posts, attendance changes, orders, saved items,
            and profile edits. It cannot be undone.
          </Txt>
          <Row>
            <Button
              label="Keep my demo"
              variant="secondary"
              onPress={() => setConfirmReset(false)}
            />
            <Button
              label="Reset demo"
              onPress={() => {
                dispatch({ type: "reset" });
                setProfile({ ...state.profile });
                router.replace("/");
                toast("A fresh start. Demo data has been reset.");
              }}
            />
          </Row>
        </Card>
      )}
    </>
  );
}
export function CampusId() {
  const { colors: c } = useTheme();
  const { state } = useStore();
  return (
    <>
      <Eyebrow>ONE CAMPUS. YOUR IDENTITY.</Eyebrow>
      <Txt size={33} weight="heading">
        A little card. A lot of belonging.
      </Txt>
      <Card
        style={{
          backgroundColor: c.dark,
          borderColor: c.dark,
          padding: 30,
          alignItems: "center",
          gap: 25,
        }}
      >
        <Txt color={c.onDark} weight="heading" size={20}>
          VIT BHOPAL UNIVERSITY
        </Txt>
        <Avatar name={state.profile.full_name} size={90} color={c.sage} />
        <View style={{ alignItems: "center", gap: 6 }}>
          <Txt color={c.white} size={30} weight="heading" translate={false}>
            {state.profile.full_name}
          </Txt>
          <Txt color={c.onDark} translate={false}>
            {state.profile.reg_no}
          </Txt>
          <Txt color={c.onDark} size={12}>
            {state.profile.branch} · Semester {state.profile.semester_index}
          </Txt>
        </View>
        <View
          style={{
            borderRadius: 16,
            padding: 25,
            backgroundColor: c.sage,
            alignItems: "center",
            gap: 10,
          }}
        >
          <QrCode size={88} color={c.dark} strokeWidth={1} />
          <Txt color={c.green} size={11} weight="bold">
            PREVIEW · NOT SCANNABLE
          </Txt>
        </View>
        <Txt color={c.onDark} size={12}>
          {state.profile.residence_type === "day_scholar"
            ? "Day scholar"
            : `${state.profile.hostel_block} · Room ${state.profile.room_no}`}
        </Txt>
      </Card>
      <Txt color={c.muted} size={13}>
        This is a visual preview, not a university access credential. Secure,
        rotating gate codes will be enabled after verified sign-in is connected.
      </Txt>
    </>
  );
}
export function Notifications() {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  useEffect(() => {
    dispatch({ type: "read" });
  }, [dispatch]);
  return (
    <>
      <Txt size={34} weight="heading">
        A few little heads-ups.
      </Txt>
      <Card>
        <Row>
          <Bell color={c.orange} size={23} />
          <View style={{ flex: 1 }}>
            <Txt size={18} weight="heading">
              Welcome to your campus, connected.
            </Txt>
            <Txt color={c.muted} size={13}>
              Explore the demo. Your changes stay on this device.
            </Txt>
          </View>
        </Row>
      </Card>
      {state.registrations.map((id) => {
        const event = events.find((e) => e.id === id);
        return event ? (
          <Card key={id} onPress={() => openDetail("event", id)}>
            <Tag>YOU’RE ON THE LIST</Tag>
            <Txt size={20} weight="heading" translate={false}>
              {event.title.replace("\n", " ")}
            </Txt>
            <Txt color={c.muted}>
              Local registration saved · In {event.day_offset} days
            </Txt>
          </Card>
        ) : null;
      })}
    </>
  );
}
export function CampusSearch() {
  const resources = useMaterials();
  const { colors: c } = useTheme();
  const [query, setQuery] = useState("");
  const { state } = useStore();
  const candidates = [
    ...faculty.map((f) => ({
      title: f.name,
      detail: `Faculty · Cabin ${f.cabin}`,
      kind: "faculty",
      id: f.id,
    })),
    ...events.map((e) => ({
      title: e.title.replace("\n", " "),
      detail: `Event · ${e.club}`,
      kind: "event",
      id: e.id,
    })),
    ...state.listings.map((l) => ({
      title: l.title,
      detail: "Marketplace",
      kind: "listing",
      id: l.id,
    })),
    ...resources.map((r) => ({
      title: r.title,
      detail: `Resource · ${r.course_code}`,
      kind: "study-material",
      id: r.id,
    })),
    ...vendors.map((v) => ({
      title: v.name,
      detail: `Food · ${v.location}`,
      kind: "vendor",
      id: v.id,
    })),
    ...state.posts.map((p) => ({
      title: p.title,
      detail: `Community · ${p.author}`,
      kind: "post",
      id: p.id,
    })),
  ];
  const results = query.trim()
    ? candidates
        .filter((x) =>
          `${x.title} ${x.detail}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .slice(0, 30)
    : [];
  return (
    <>
      <Txt size={34} weight="heading">
        What are you looking for?
      </Txt>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="Search your campus"
      />
      {!query.trim() ? (
        <Empty
          title="A whole campus, one search."
          body="Try “coffee”, “DSA”, “headphones”, or a faculty member’s name."
        />
      ) : results.length ? (
        results.map((result) => (
          <Card
            key={`${result.kind}:${result.id}`}
            onPress={() => openDetail(result.kind, result.id)}
          >
            <Row>
              <View style={{ flex: 1 }}>
                <Txt weight="heading" size={18} translate={false}>
                  {result.title}
                </Txt>
                <Txt color={c.muted} size={12}>
                  {result.detail}
                </Txt>
              </View>
              <ArrowRight size={18} color={c.muted} />
            </Row>
          </Card>
        ))
      ) : (
        <Empty
          title="Nothing turned up, yet."
          body="Try a shorter word, a course code, or another spelling."
        />
      )}
    </>
  );
}
export function About() {
  const { colors: c } = useTheme();
  return (
    <>
      <Brand />
      <Txt size={38} weight="heading">
        Big campus. Little moments.
      </Txt>
      <Txt size={17} color={c.muted}>
        VITBuddy brings the in-between parts of student life together: your next
        class, a shared ride, a good meal, and the people who make campus feel
        like home.
      </Txt>
      <Card style={{ backgroundColor: c.sage }}>
        <Eyebrow color={c.green}>THIS BUILD</Eyebrow>
        <Txt size={21} weight="heading">
          An Expo frontend, ready to explore.
        </Txt>
        <Txt color={c.green}>
          This local demo works without a server. Your profile, posts, saved
          finds and attendance are stored on this device.
        </Txt>
      </Card>
      <Card>
        <Txt weight="heading" size={20}>
          A fresh look, familiar campus needs.
        </Txt>
        <Txt color={c.muted}>
          Feature scope comes from the original VITBuddy repository and the
          current engineering specs. Faculty cabins and mess menus are
          historical reference data; the other content is illustrative.
        </Txt>
      </Card>
      <Txt color={c.muted} size={13}>
        Real authentication, transactions, university credentials, protected
        materials, and live messages require backend integration. This demo does
        not establish production capacity or hosting cost.
      </Txt>
      <Button
        label="Explore campus"
        onPress={() => router.replace("/campus")}
      />
    </>
  );
}
