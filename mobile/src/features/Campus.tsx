import { MotionPressable as Pressable } from "../ui/motion";
import { useCampusNow } from "../lib/useCampusNow";
import { router, useLocalSearchParams } from "expo-router";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Car,
  MapPin,
  MessageCircle,
  Plus,
} from "lucide-react-native";
import { useState } from "react";
import { Image, useWindowDimensions, View } from "react-native";
import { events } from "../data/fixtures";
import { useStore } from "../data/store";
import { money } from "../lib/domain";
import { EventCover } from "../ui/event-cover";
import { ServiceGlyph } from "../ui/illustrations";
import { EventArt, photos } from "../ui/art";
import {
  Avatar,
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  IconButton,
  Page,
  Row,
  SearchField,
  Tag,
  Txt,
} from "../ui/primitives";
import { DestinationNav } from "../ui/workspace";
import { openDetail } from "../ui/shell";
import { useLanguage, useTheme } from "../ui/preferences";
export default function Campus() {
  const { colors: c } = useTheme();
  const { locale, t } = useLanguage();
  const now = useCampusNow();
  const params = useLocalSearchParams<{ tab?: string }>();
  const options = ["Community", "Events", "Marketplace", "Cab share"];
  const tab = options.includes(params.tab ?? "") ? params.tab! : "Events";
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const { state, dispatch } = useStore();
  const { width } = useWindowDimensions();
  const columns = width > 1350 ? 3 : width >= 360 ? 2 : 1;
  const setTab = (value: string) => {
    router.setParams({ tab: value });
    setFilter("All");
    setQuery("");
  };
  const visiblePosts = state.posts.filter(
    (p) =>
      (filter === "All" ||
        (filter === "Projects"
          ? p.type === "project_recruit"
          : filter === "FFCS"
            ? p.type === "slot_notice"
            : p.type === "general")) &&
      `${p.title} ${p.body}`.toLowerCase().includes(query.toLowerCase()),
  );
  const visibleListings = state.listings.filter(
    (l) =>
      !l.sold &&
      (filter === "All" ||
        l.category === filter ||
        (filter === "Saved" && state.saved.includes(l.id))) &&
      l.title.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Page
      title="Around campus"
      subtitle="Your community, upcoming events, and campus exchange."
    >
      <DestinationNav
        items={[
          { label: "Events", glyph: "ticket" },
          { label: "Community", glyph: "people" },
          { label: "Marketplace", glyph: "shop" },
          { label: "Cab share", glyph: "ride" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "Community" && (
        <View
          style={{ flexDirection: width >= 1100 ? "row" : "column", gap: 32 }}
        >
          <View style={{ flex: 1, gap: 20 }}>
            <Card style={{ borderWidth: 0, borderBottomWidth: 0, padding: 0 }}>
              <Row>
                <ServiceGlyph kind="people" size={46} />
                <View style={{ flex: 1 }}>
                  <Txt size={16} weight="bold" color={c.purple}>
                    Campus conversations
                  </Txt>
                  <Txt size={12} color={c.purple}>
                    Questions, project teams, and FFCS notices.
                  </Txt>
                </View>
              </Row>
              <Button
                label="Start a conversation"
                icon={Plus}
                small
                onPress={() => openDetail("compose")}
              />
            </Card>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search campus conversations"
            />
            <Chips
              options={["All", "General", "Projects", "FFCS"]}
              value={filter}
              onChange={setFilter}
            />
            {visiblePosts.map((p) => (
              <Card
                key={p.id}
                style={{
                  borderWidth: 0,
                  borderTopWidth: 1,
                  borderRadius: 0,
                  paddingHorizontal: 0,
                  paddingVertical: 24,
                  backgroundColor: "transparent",
                  gap: 18,
                }}
              >
                <Row>
                  <Avatar
                    name={p.author}
                    color={p.type === "project_recruit" ? c.sage : c.lilac}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt size={13} weight="bold" translate={false}>
                      {p.author}
                    </Txt>
                    <Txt size={10} color={c.muted}>
                      {p.reg_no} · Student
                    </Txt>
                  </View>
                  <Tag
                    bg={p.type === "project_recruit" ? c.sage : c.paper}
                    color={c.muted}
                  >
                    {p.type === "project_recruit"
                      ? "FIND YOUR TEAM"
                      : p.type === "slot_notice"
                        ? `FFCS · ${p.slot_code}`
                        : "CAMPUS LIFE"}
                  </Tag>
                </Row>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`Read ${p.title}`)}
                  onPress={() => openDetail("post", p.id)}
                  style={{ gap: 8, minHeight: 44 }}
                >
                  <Txt size={19} weight="heading" translate={false}>
                    {p.title}
                  </Txt>
                  <Txt color={c.muted} size={14} translate={false}>
                    {p.body}
                  </Txt>
                </Pressable>
                <Row style={{ justifyContent: "space-between" }}>
                  <Row>
                    <Row
                      style={{
                        borderWidth: 1,
                        borderColor: c.line,
                        borderRadius: 24,
                        gap: 0,
                      }}
                    >
                      <IconButton
                        icon={ArrowUp}
                        label={`Upvote ${p.title}`}
                        active={state.votes[p.id] === 1}
                        onPress={() =>
                          dispatch({ type: "vote", id: p.id, value: 1 })
                        }
                      />
                      <Txt size={12} weight="bold">
                        {p.score + (state.votes[p.id] ?? 0)}
                      </Txt>
                      <IconButton
                        icon={ArrowDown}
                        label={`Downvote ${p.title}`}
                        active={state.votes[p.id] === -1}
                        onPress={() =>
                          dispatch({ type: "vote", id: p.id, value: -1 })
                        }
                      />
                    </Row>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openDetail("post", p.id)}
                      style={{
                        minHeight: 44,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <MessageCircle size={16} color={c.muted} />
                      <Txt size={12} color={c.muted}>
                        {p.comments.length} replies
                      </Txt>
                    </Pressable>
                  </Row>
                  <IconButton
                    icon={Bookmark}
                    label={`Save ${p.title}`}
                    active={state.saved.includes(p.id)}
                    onPress={() =>
                      dispatch({ type: "toggle", key: "saved", id: p.id })
                    }
                  />
                </Row>
              </Card>
            ))}
            {!visiblePosts.length && (
              <Empty
                title="A little quiet here."
                body="Try another search, or be the first to start this conversation."
                action={
                  <Button
                    label="Write a post"
                    onPress={() => openDetail("compose")}
                  />
                }
              />
            )}
          </View>
          {width >= 1100 && (
            <View style={{ width: 280, gap: 20 }}>
              <Eyebrow>Upcoming events</Eyebrow>
              {events.slice(0, 2).map((event, i) => (
                <Card
                  key={event.id}
                  onPress={() => openDetail("event", event.id)}
                  style={{
                    backgroundColor: i ? c.sage : c.event,
                    borderWidth: 0,
                  }}
                >
                  <EventArt variant={i} width={130} />
                  <Txt
                    weight="heading"
                    size={23}
                    color={i ? c.green : c.eventInk}
                    translate={false}
                  >
                    {event.title.replace("\n", " ")}
                  </Txt>
                  <Txt
                    size={12}
                    color={i ? c.green : c.eventInk}
                    translate={false}
                  >
                    {event.club}
                  </Txt>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Txt size={12} color={i ? c.green : c.eventInk}>
                      In {event.day_offset} days
                    </Txt>
                    <ArrowUpRight size={18} color={i ? c.green : c.eventInk} />
                  </Row>
                </Card>
              ))}
              <Button
                label="See all"
                variant="secondary"
                onPress={() => setTab("Events")}
              />
              <Txt size={11} color={c.muted}>
                Demo events · Registrations are saved on this device.
              </Txt>
            </View>
          )}
        </View>
      )}
      {tab === "Events" && (
        <>
          <Row>
            <Eyebrow>MAKE ROOM FOR A MEMORY</Eyebrow>
            <View style={{ flex: 1 }} />
            <Txt color={c.muted} size={12}>
              {state.registrations.length} registered
            </Txt>
          </Row>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
            {events.map((event, i) => (
              <View
                key={event.id}
                style={{
                  width: width >= 1100 ? "48.5%" : "100%",
                }}
              >
                <Card style={{ padding: 0, borderBottomWidth: 0 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={event.title.replace("\n", " ")}
                    onPress={() => openDetail("event", event.id)}
                  >
                    <View style={{ overflow: "hidden" }}>
                      <EventCover
                        title={event.title}
                        category={event.category}
                        variant={i}
                      />
                    </View>
                    <View style={{ paddingVertical: 16, gap: 12 }}>
                      <Txt weight="bold" translate={false}>
                        {event.club}
                      </Txt>
                      <Row>
                        <CalendarDays size={15} color={c.muted} />
                        <Txt size={12} color={c.muted}>
                          In {event.day_offset} days
                        </Txt>
                      </Row>
                      <Row>
                        <MapPin size={15} color={c.muted} />
                        <Txt size={12} color={c.muted} translate={false}>
                          {event.venue}
                        </Txt>
                      </Row>
                    </View>
                  </Pressable>
                  <View style={{ paddingBottom: 22 }}>
                    <Button
                      label={
                        state.registrations.includes(event.id)
                          ? "Registered · View event"
                          : "Count me in"
                      }
                      variant={
                        state.registrations.includes(event.id)
                          ? "secondary"
                          : "dark"
                      }
                      onPress={() => openDetail("event", event.id)}
                    />
                  </View>
                </Card>
              </View>
            ))}
          </View>
          <Txt color={c.muted} size={11}>
            Demo events · Registrations are saved on this device.
          </Txt>
        </>
      )}
      {tab === "Marketplace" && (
        <>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Txt size={20} weight="heading">
                Marketplace
              </Txt>
              <Txt size={12} color={c.muted}>
                PRE-LOVED. NEXT CHAPTER.
              </Txt>
            </View>
            <Button
              label="List something"
              icon={Plus}
              small
              variant="secondary"
              onPress={() => openDetail("new-listing")}
            />
          </Row>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search books, electronics, cycles…"
          />
          <Chips
            options={["All", "Electronics", "Books", "Cycles", "Saved"]}
            value={filter}
            onChange={setFilter}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
            {visibleListings.map((l) => (
              <Card
                key={l.id}
                style={{
                  width:
                    columns === 3 ? "31.8%" : columns === 2 ? "47.5%" : "100%",
                  flexGrow: 1,
                  padding: 0,
                  borderBottomWidth: 0,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`View ${l.title}`)}
                  onPress={() => openDetail("listing", l.id)}
                >
                  <Image
                    source={photos[l.image]}
                    style={{
                      width: "100%",
                      height: width >= 700 ? 200 : 140,
                      borderRadius: 20,
                    }}
                    accessibilityLabel={l.title}
                  />
                  <View style={{ padding: width >= 700 ? 20 : 12, gap: 8 }}>
                    <Txt size={20} weight="heading">
                      {money(l.price_paise)}
                    </Txt>
                    <Txt size={16} weight="heading" translate={false}>
                      {l.title}
                    </Txt>
                    <Txt size={12} color={c.muted}>
                      {l.condition}
                    </Txt>
                  </View>
                </Pressable>
                <View
                  style={{
                    paddingHorizontal: width >= 700 ? 20 : 10,
                    paddingBottom: 12,
                  }}
                >
                  <Button
                    small
                    label={
                      state.saved.includes(l.id)
                        ? "Saved to your finds"
                        : "Save this find"
                    }
                    icon={Bookmark}
                    variant="secondary"
                    onPress={() =>
                      dispatch({ type: "toggle", key: "saved", id: l.id })
                    }
                  />
                </View>
              </Card>
            ))}
          </View>
          {!visibleListings.length && (
            <Empty
              title="No finds just yet."
              body="Try another category or save something you like."
            />
          )}
        </>
      )}
      {tab === "Cab share" && (
        <>
          <Card style={{ borderWidth: 0, borderBottomWidth: 0, padding: 0 }}>
            <Row>
              <View style={{ flex: 1, gap: 8 }}>
                <Txt size={20} weight="heading" color={c.green}>
                  SAME WAY? SHARE THE WAY.
                </Txt>
                <Txt size={13} color={c.green}>
                  Find students heading your way. Split the actual fare
                  together.
                </Txt>
              </View>
              <ServiceGlyph kind="ride" size={64} />
            </Row>
            <Button
              label="Offer a ride share"
              icon={Plus}
              small
              variant="secondary"
              onPress={() => openDetail("new-trip")}
            />
          </Card>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Where are you headed?"
          />
          {state.trips
            .filter(
              (t) =>
                !t.cancelled &&
                (!t.departs_at || Date.parse(t.departs_at) > now.getTime()) &&
                t.destination.toLowerCase().includes(query.toLowerCase()),
            )
            .map((t) => {
              const joined = state.joined_trips.includes(t.id);
              return (
                <Card key={t.id}>
                  <Row>
                    <View
                      style={{
                        backgroundColor: c.lilac,
                        padding: 14,
                        borderRadius: 13,
                      }}
                    >
                      <Car size={25} color={c.purple} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Txt size={20} weight="heading">
                        {t.destination}
                      </Txt>
                      <Txt color={c.muted} size={12}>
                        {t.departs_at
                          ? new Date(t.departs_at).toLocaleString(locale, {
                              timeZone: "Asia/Kolkata",
                              day: "numeric",
                              month: "short",
                              hour: "numeric",
                              minute: "2-digit",
                            })
                          : `In ${t.day_offset} days · ${t.time}`}
                      </Txt>
                    </View>
                    <Tag>
                      {joined
                        ? "YOU’RE IN"
                        : `${t.seats_total - t.members_count} SEATS LEFT`}
                    </Tag>
                  </Row>
                  <Row>
                    <MapPin size={14} color={c.muted} />
                    <Txt color={c.muted} size={12}>
                      {t.origin}
                    </Txt>
                  </Row>
                  <Txt color={c.muted}>{t.notes}</Txt>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Row>
                      <Avatar name={t.creator} size={28} />
                      <Txt size={12}>{t.creator}</Txt>
                    </Row>
                    <Button
                      label="View trip"
                      variant="secondary"
                      small
                      onPress={() => openDetail("trip", t.id)}
                    />
                  </Row>
                </Card>
              );
            })}
          {!state.trips.some(
            (t) =>
              !t.cancelled &&
              (!t.departs_at || Date.parse(t.departs_at) > now.getTime()) &&
              t.destination.toLowerCase().includes(query.toLowerCase()),
          ) && (
            <Empty
              title="No one heading there yet."
              body="Try Bhopal Airport, the station, or DB City Mall."
            />
          )}
        </>
      )}
    </Page>
  );
}
