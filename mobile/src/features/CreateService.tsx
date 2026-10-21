import { router } from "expo-router";
import { useState } from "react";
import { Image } from "react-native";
import { localId, useStore } from "../data/store";
import { parseRupees } from "../lib/domain";
import { photos } from "../ui/art";
import {
  Button,
  Card,
  Chips,
  Eyebrow,
  Field,
  Tag,
  Txt,
} from "../ui/primitives";
import { useTheme } from "../ui/preferences";
export default function CreateService({
  kind,
}: {
  kind: "listing" | "trip" | "lost";
}) {
  const { colors: c } = useTheme();
  const { state, dispatch, toast } = useStore();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Books");
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState("Good condition");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [seats, setSeats] = useState("4");
  const [location, setLocation] = useState(
    kind === "trip" ? "Main gate, VIT Bhopal" : "",
  );
  const [lostKind, setLostKind] = useState("Lost");
  const [error, setError] = useState("");
  const image =
    category === "Books"
      ? "books"
      : category === "Cycles"
        ? "bike"
        : "headphones";
  function submit() {
    if (!title.trim() || !description.trim()) {
      setError("Add a title and a few useful details.");
      return;
    }
    const id = localId();
    if (kind === "listing") {
      const paise = parseRupees(price);
      if (paise === null || paise > 100000000) {
        setError(
          "Enter a price from ₹0 to ₹10,00,000, with at most two decimal places.",
        );
        return;
      }
      dispatch({
        type: "listing",
        listing: {
          id,
          title: title.trim(),
          description: description.trim(),
          category,
          condition,
          price_paise: paise,
          seller: state.profile.full_name,
          image,
          owned: true,
        },
      });
      router.replace({ pathname: "/detail", params: { kind: "listing", id } });
    } else if (kind === "trip") {
      const departs = new Date(`${date}T${time}:00+05:30`);
      const dateValid =
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date;
      if (
        !location.trim() ||
        !dateValid ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        !Number.isFinite(departs.getTime()) ||
        departs.getTime() <= Date.now() ||
        !/^[2-8]$/.test(seats)
      ) {
        setError(
          "Add a meeting point, a future date, a 24-hour time (HH:MM), and 2–8 total seats including you.",
        );
        return;
      }
      dispatch({
        type: "trip",
        trip: {
          id,
          destination: title.trim(),
          origin: location.trim(),
          notes: description.trim(),
          day_offset: 0,
          time,
          departs_at: departs.toISOString(),
          seats_total: Number(seats),
          members_count: 1,
          creator: state.profile.full_name,
          owned: true,
        },
      });
      router.replace({ pathname: "/detail", params: { kind: "trip", id } });
    } else {
      if (!location.trim()) {
        setError("Add where the item was lost or found.");
        return;
      }
      dispatch({
        type: "lostItem",
        item: {
          id,
          title: title.trim(),
          description: description.trim(),
          location: location.trim(),
          author: state.profile.full_name,
          kind: lostKind === "Lost" ? "lost" : "found",
          owned: true,
        },
      });
      router.replace({ pathname: "/detail", params: { kind: "lost" } });
    }
    toast("Added to your local campus demo.");
  }
  return (
    <>
      <Eyebrow>A LITTLE SOMETHING TO SHARE</Eyebrow>
      <Txt size={33} weight="heading">
        {kind === "listing"
          ? "Give it a next chapter."
          : kind === "trip"
            ? "Going somewhere? Bring a buddy."
            : "Help it find its way back."}
      </Txt>
      <Tag bg={c.yellow} color={c.warningInk}>
        LOCAL DEMO · VISIBLE ONLY ON THIS DEVICE
      </Tag>
      <Card>
        {kind === "lost" && (
          <Chips
            options={["Lost", "Found"]}
            value={lostKind}
            onChange={setLostKind}
          />
        )}
        <Field
          label={kind === "trip" ? "Destination" : "Title"}
          value={title}
          onChangeText={setTitle}
          placeholder={
            kind === "trip"
              ? "e.g. Bhopal Airport"
              : kind === "listing"
                ? "e.g. My second-year textbooks"
                : "e.g. Blue water bottle"
          }
        />
        <Field
          label="Details"
          value={description}
          onChangeText={setDescription}
          placeholder={
            kind === "trip"
              ? "Luggage, meeting instructions, fare arrangements…"
              : "A few helpful details for your campus neighbours…"
          }
          multiline
        />
        {kind === "listing" ? (
          <>
            <Txt weight="bold" size={12}>
              Category
            </Txt>
            <Chips
              options={["Books", "Electronics", "Cycles"]}
              value={category}
              onChange={setCategory}
            />
            <Field
              label="Price in rupees"
              value={price}
              onChangeText={setPrice}
              keyboardType="numeric"
              placeholder="e.g. 650.00"
            />
            <Txt weight="bold" size={12}>
              Condition
            </Txt>
            <Chips
              options={["Like new", "Good condition", "Well loved"]}
              value={condition}
              onChange={setCondition}
            />
            <Image
              source={photos[image]}
              style={{ height: 140, width: "100%", borderRadius: 12 }}
            />
            <Txt color={c.muted} size={11}>
              Illustrative category photo for this demo. Real photo uploads
              require the connected upload service.
            </Txt>
          </>
        ) : (
          <Field
            label={kind === "trip" ? "Meeting point" : "Last seen / found at"}
            value={location}
            onChangeText={setLocation}
            placeholder="e.g. Library, second floor"
          />
        )}
        {kind === "trip" && (
          <>
            <Field
              label="Departure date (YYYY-MM-DD)"
              value={date}
              onChangeText={setDate}
              placeholder="2026-10-24"
            />
            <Field
              label="Departure time (HH:MM, India time)"
              value={time}
              onChangeText={setTime}
              placeholder="06:30"
            />
            <Field
              label="Total seats, including you (2–8)"
              value={seats}
              onChangeText={setSeats}
              keyboardType="numeric"
            />
          </>
        )}
        {!!error && (
          <Txt color={c.red} size={13}>
            {error}
          </Txt>
        )}
        <Button
          label={
            kind === "listing"
              ? "Publish demo listing"
              : kind === "trip"
                ? "Create demo trip"
                : "Post item report"
          }
          onPress={submit}
        />
      </Card>
    </>
  );
}
