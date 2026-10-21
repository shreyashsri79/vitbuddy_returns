import { useCampusNow } from "../lib/useCampusNow";
import { router } from "expo-router";
import {
  ArrowUp,
  Bookmark,
  CalendarDays,
  Car,
  Check,
  MapPin,
  MessageCircle,
  Send,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { Image, View } from "react-native";
import { events } from "../data/fixtures";
import { localId, useStore } from "../data/store";
import { money } from "../lib/domain";
import { photos } from "../ui/art";
import { EventCover } from "../ui/event-cover";
import {
  Avatar,
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  Field,
  IconButton,
  Row,
  Tag,
  Txt,
} from "../ui/primitives";
import { openDetail } from "../ui/shell";
import { useLanguage, useTheme } from "../ui/preferences";
export function EventDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const event = events.find((e) => e.id === id);
  const { state, dispatch, toast } = useStore();
  if (!event)
    return (
      <Empty
        title="This event isn’t on the board."
        body="Explore Campus to find another plan."
      />
    );
  const registered = state.registrations.includes(id);
  return (
    <>
      <Card style={{ padding: 0, overflow: "hidden", borderWidth: 0 }}>
        <EventCover
          title={event.title}
          category={event.category}
          variant={events.indexOf(event)}
        />
      </Card>
      <Txt weight="bold" translate={false}>
        {event.club}
      </Txt>
      <Card>
        <Row>
          <CalendarDays color={c.purple} size={20} />
          <Txt>In {event.day_offset} days · Demo event</Txt>
        </Row>
        <Row>
          <MapPin color={c.purple} size={20} />
          <Txt translate={false}>{event.venue}</Txt>
        </Row>
        <Row>
          <Users color={c.purple} size={20} />
          <Txt>
            {event.seats - (registered ? 1 : 0)} spots available · Free to join
          </Txt>
        </Row>
      </Card>
      <Txt size={17} color={c.muted} translate={false}>
        {event.summary}
      </Txt>
      <Button
        label={
          registered
            ? "You’re registered · Cancel registration"
            : "Save me a spot"
        }
        icon={registered ? Check : CalendarDays}
        variant={registered ? "secondary" : "primary"}
        onPress={() => {
          dispatch({ type: "toggle", key: "registrations", id });
          toast(
            registered
              ? "Demo registration cancelled."
              : "You’re on the demo list. Registration saved on this device.",
          );
        }}
      />
      <Txt color={c.muted} size={12}>
        This sample event is part of the local demo; no organizer is contacted.
      </Txt>
    </>
  );
}
export function PostDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const [reply, setReply] = useState("");
  const post = state.posts.find((p) => p.id === id);
  if (!post)
    return (
      <Empty
        title="Conversation not found."
        body="Try another conversation from the Campus tab."
      />
    );
  return (
    <>
      <Row>
        <Avatar name={post.author} size={44} color={c.lilac} />
        <View>
          <Txt weight="bold" translate={false}>
            {post.author}
          </Txt>
          <Txt color={c.muted} size={12} translate={false}>
            {post.reg_no}
          </Txt>
        </View>
        <View style={{ flex: 1 }} />
        <IconButton
          icon={Bookmark}
          label="Save post"
          active={state.saved.includes(id)}
          onPress={() => dispatch({ type: "toggle", key: "saved", id })}
        />
      </Row>
      <Txt size={32} weight="heading" translate={false}>
        {post.title}
      </Txt>
      <Txt size={16} color={c.muted} translate={false}>
        {post.body}
      </Txt>
      <Row>
        <Button
          label={`${post.score + (state.votes[id] ?? 0)} · ${state.votes[id] === 1 ? "Upvoted" : "Upvote"}`}
          icon={ArrowUp}
          variant="secondary"
          onPress={() => dispatch({ type: "vote", id, value: 1 })}
        />
        <Txt color={c.muted}>{post.comments.length} replies</Txt>
      </Row>
      <View style={{ height: 1, backgroundColor: c.line }} />
      <Txt size={23} weight="heading">
        Keep the conversation going.
      </Txt>
      {post.comments.map((comment) => (
        <Card key={comment.id}>
          <Row>
            <Avatar name={comment.author} size={29} />
            <Txt weight="bold" size={12} translate={false}>
              {comment.author}
            </Txt>
          </Row>
          <Txt translate={false}>{comment.body}</Txt>
        </Card>
      ))}
      {!post.comments.length && (
        <Txt color={c.muted}>A good conversation starts with one reply.</Txt>
      )}
      <Field
        label="Your reply"
        value={reply}
        onChangeText={setReply}
        placeholder="Add something to the conversation…"
        multiline
      />
      <Button
        label="Post reply"
        icon={Send}
        disabled={!reply.trim()}
        onPress={() => {
          dispatch({
            type: "comment",
            id,
            author: state.profile.full_name,
            body: reply.trim(),
            commentId: localId(),
          });
          setReply("");
        }}
      />
    </>
  );
}
export function Compose({ type }: { type?: string }) {
  const { colors: c } = useTheme();
  const { state, dispatch, toast } = useStore();
  const [category, setCategory] = useState(
    type === "slot_notice" ? "FFCS notice" : "General",
  );
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  function submit() {
    if (!title.trim() || !body.trim()) {
      setError("Add a title and a little detail.");
      return;
    }
    if (category !== "General" && !code.trim()) {
      setError(
        category === "Find a team"
          ? "Add the course code for this project."
          : "Choose a slot code.",
      );
      return;
    }
    if (
      category === "FFCS notice" &&
      !["A1", "B1", "C1", "D1"].includes(code.trim().toUpperCase())
    ) {
      setError("The demo timetable supports A1, B1, C1, and D1.");
      return;
    }
    const id = localId();
    dispatch({
      type: "post",
      post: {
        id,
        title: title.trim(),
        body: body.trim(),
        author: state.profile.full_name,
        reg_no: state.profile.reg_no,
        type:
          category === "General"
            ? "general"
            : category === "Find a team"
              ? "project_recruit"
              : "slot_notice",
        ...(category === "Find a team"
          ? { course_code: code.trim().toUpperCase() }
          : category === "FFCS notice"
            ? { slot_code: code.trim().toUpperCase() }
            : {}),
        comments: [],
        score: 0,
        created_at: new Date().toISOString(),
      },
    });
    toast("Posted to your local demo community.");
    router.replace({ pathname: "/detail", params: { kind: "post", id } });
  }
  return (
    <>
      <Eyebrow>THERE’S ROOM FOR YOUR VOICE</Eyebrow>
      <Txt size={33} weight="heading">
        Start something good.
      </Txt>
      <Chips
        options={["General", "Find a team", "FFCS notice"]}
        value={category}
        onChange={(value) => {
          setCategory(value);
          setCode("");
        }}
      />
      <Card>
        <Row>
          <Avatar name={state.profile.full_name} />
          <View>
            <Txt weight="bold" translate={false}>
              {state.profile.full_name}
            </Txt>
            <Txt color={c.muted} size={11}>
              Posting with your name · {state.profile.reg_no}
            </Txt>
          </View>
        </Row>
        <Field
          label="Give it a title"
          value={title}
          onChangeText={setTitle}
          placeholder="What’s on your mind?"
        />
        {category !== "General" && (
          <Field
            label={
              category === "Find a team"
                ? "Course code"
                : "Slot code (A1, B1, C1, D1)"
            }
            value={code}
            onChangeText={setCode}
            placeholder={category === "Find a team" ? "CSE2001" : "A1"}
          />
        )}
        <Field
          label="The little details"
          value={body}
          onChangeText={setBody}
          multiline
          placeholder="A question, an idea, a tiny campus discovery…"
        />
        {!!error && (
          <Txt color={c.red} size={12}>
            {error}
          </Txt>
        )}
        <Button label="Post to the community" icon={Send} onPress={submit} />
      </Card>
    </>
  );
}
export function ListingDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const listing = state.listings.find((l) => l.id === id);
  if (!listing)
    return (
      <Empty
        title="This find has wandered off."
        body="Head back to the marketplace for more campus finds."
      />
    );
  return (
    <>
      <Image
        source={photos[listing.image]}
        style={{ width: "100%", height: 310, borderRadius: 18 }}
        accessibilityLabel={listing.title}
      />
      <Row style={{ justifyContent: "space-between" }}>
        <Tag>{listing.condition}</Tag>
        <Txt size={32} weight="heading">
          {money(listing.price_paise)}
        </Txt>
      </Row>
      <Txt size={32} weight="heading" translate={false}>
        {listing.title}
      </Txt>
      <Txt color={c.muted} size={16} translate={false}>
        {listing.description}
      </Txt>
      <Card>
        <Row>
          <Avatar name={listing.seller} />
          <View>
            <Txt weight="bold">{listing.seller}</Txt>
            <Txt size={12} color={c.muted}>
              Student · Meet on campus
            </Txt>
          </View>
        </Row>
      </Card>
      {listing.owned ? (
        <Button
          label={listing.sold ? "Marked as sold" : "Mark as sold"}
          disabled={listing.sold}
          onPress={() => dispatch({ type: "sold", id })}
        />
      ) : (
        <Button
          label="Message seller"
          icon={MessageCircle}
          onPress={() => openDetail("chat", id)}
        />
      )}
      <Button
        label={
          state.saved.includes(id) ? "Saved to your finds" : "Save this find"
        }
        icon={Bookmark}
        variant="secondary"
        onPress={() => dispatch({ type: "toggle", key: "saved", id })}
      />
      <Txt size={12} color={c.muted}>
        Demo listing · No payment or real message is sent.
      </Txt>
    </>
  );
}
export function TripDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { locale } = useLanguage();
  const now = useCampusNow();
  const { state, dispatch, toast } = useStore();
  const trip = state.trips.find((t) => t.id === id);
  if (!trip)
    return (
      <Empty title="Trip not found." body="Try another route from Cab share." />
    );
  const joined = state.joined_trips.includes(id);
  const seats = trip.seats_total - trip.members_count - (joined ? 1 : 0);
  return (
    <>
      <Card style={{ backgroundColor: c.lilac }}>
        <Car size={44} color={c.purple} strokeWidth={1.3} />
        <Eyebrow color={c.purple}>SAME DIRECTION. BETTER COMPANY.</Eyebrow>
        <Txt size={34} weight="heading">
          {trip.destination}
        </Txt>
        <Txt color={c.purple}>
          {trip.departs_at
            ? new Date(trip.departs_at).toLocaleString(locale, {
                timeZone: "Asia/Kolkata",
              })
            : `In ${trip.day_offset} days · ${trip.time}`}
        </Txt>
      </Card>
      <Card>
        <Row>
          <MapPin size={20} color={c.purple} />
          <View>
            <Txt size={11} color={c.muted}>
              MEETING POINT
            </Txt>
            <Txt weight="bold">{trip.origin}</Txt>
          </View>
        </Row>
        <Row>
          <Users size={20} color={c.purple} />
          <Txt>
            {seats} seats left of {trip.seats_total}
          </Txt>
        </Row>
      </Card>
      <Txt size={16} color={c.muted}>
        {trip.notes}
      </Txt>
      <Card>
        <Eyebrow>YOUR TRAVEL COMPANY</Eyebrow>
        <Row>
          <Avatar name={trip.creator} />
          <Txt>{trip.creator} · Trip creator</Txt>
        </Row>
        {joined && (
          <Row>
            <Avatar name={state.profile.full_name} color={c.peach} />
            <Txt>{state.profile.full_name} · You</Txt>
          </Row>
        )}
      </Card>
      {trip.owned ? (
        <Button
          label={trip.cancelled ? "Trip cancelled" : "Cancel my trip"}
          disabled={trip.cancelled}
          variant="secondary"
          onPress={() => dispatch({ type: "cancelTrip", id })}
        />
      ) : (
        <Button
          label={
            joined
              ? "Leave this trip"
              : seats > 0
                ? "I’m heading that way"
                : "Trip is full"
          }
          disabled={
            trip.cancelled ||
            (!joined &&
              (seats <= 0 ||
                (!!trip.departs_at &&
                  Date.parse(trip.departs_at) <= now.getTime())))
          }
          variant={joined ? "secondary" : "primary"}
          onPress={() => {
            dispatch({ type: "toggle", key: "joined_trips", id });
            toast(
              joined
                ? "You’ve left the demo trip."
                : "You’re in! Saved to your local demo.",
            );
          }}
        />
      )}
      <Txt size={12} color={c.muted}>
        Demo trip · Joining does not book a cab or contact other students.
      </Txt>
    </>
  );
}
export function ChatDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const [body, setBody] = useState("");
  const listing = state.listings.find((l) => l.id === id);
  const lost = state.lost_found.find((l) => l.id === id);
  const name = listing?.seller ?? lost?.author;
  if (!name)
    return (
      <Empty
        title="Conversation not found."
        body="Start a chat from a marketplace or lost-and-found item."
      />
    );
  const messages = state.chats[id] ?? [];
  return (
    <>
      <Row>
        <Avatar name={name} size={45} />
        <View>
          <Txt size={23} weight="heading">
            {name}
          </Txt>
          <Txt color={c.muted} size={12} translate={false}>
            {listing?.title ?? lost?.title}
          </Txt>
        </View>
      </Row>
      <Tag bg={c.yellow} color={c.warningInk}>
        LOCAL CHAT PREVIEW · MESSAGES ARE NOT SENT
      </Tag>
      {!messages.length && (
        <Empty
          title="Say a little hello."
          body="Ask about the item or suggest a campus meeting spot. Your message stays on this device in demo mode."
        />
      )}
      {messages.map((message, index) => (
        <View
          key={index}
          style={{
            alignSelf: "flex-end",
            maxWidth: "90%",
            padding: 18,
            borderRadius: 16,
            borderBottomRightRadius: 3,
            backgroundColor: c.sage,
            gap: 5,
          }}
        >
          <Txt size={10} color={c.green}>
            {message.author} · Local preview
          </Txt>
          <Txt translate={false}>{message.body}</Txt>
        </View>
      ))}
      <Field
        label="Message"
        value={body}
        onChangeText={setBody}
        placeholder="Hey, is this still available?"
        multiline
      />
      <Button
        label="Add message to preview"
        disabled={!body.trim()}
        icon={Send}
        onPress={() => {
          dispatch({
            type: "chat",
            id,
            author: state.profile.full_name,
            body: body.trim(),
          });
          setBody("");
        }}
      />
    </>
  );
}
