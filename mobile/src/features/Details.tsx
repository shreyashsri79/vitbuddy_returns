import { ArrowLeft } from "lucide-react-native";
import { useLanguage } from "../ui/preferences";
import { router, Stack, useLocalSearchParams } from "expo-router";
import React from "react";
import { View } from "react-native";
import { Empty, IconButton, Page } from "../ui/primitives";
import {
  ChatDetail,
  Compose,
  EventDetail,
  ListingDetail,
  PostDetail,
  TripDetail,
} from "./CampusDetails";
import CreateService from "./CreateService";
import { CartDetail, OrderingUnavailable, VendorDetail } from "./FoodDetails";
import {
  About,
  CampusId,
  CampusSearch,
  Faculty,
  LostFound,
  Notifications,
  Profile,
} from "./ServiceDetails";
import ScanTimetable from "./study/ScanTimetable";
import Settings from "./Settings";
import MaterialDetail from "./study/MaterialDetail";
import UploadResource from "./study/UploadResource";
import Practice, { AttemptReview } from "./study/Practice";
export default function Details() {
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const kind = params.kind ?? "";
  const id = params.id ?? "";
  const screens: Record<string, React.ReactNode> = {
    "ffcs-scan": <ScanTimetable />,
    "study-material": <MaterialDetail id={id} />,
    "study-upload": <UploadResource category={id} />,
    "study-practice": <Practice id={id} />,
    "study-attempt": <AttemptReview id={id} />,
    settings: <Settings />,
    "new-listing": <CreateService kind="listing" />,
    "new-trip": <CreateService kind="trip" />,
    "new-lost": <CreateService kind="lost" />,
    vendor: <VendorDetail id={id} />,
    cart: <CartDetail />,
    order: <OrderingUnavailable />,
    orders: <OrderingUnavailable />,
    event: <EventDetail id={id} />,
    post: <PostDetail id={id} />,
    compose: <Compose type={id} />,
    listing: <ListingDetail id={id} />,
    trip: <TripDetail id={id} />,
    chat: <ChatDetail id={id} />,
    faculty: <Faculty />,
    lost: <LostFound />,
    profile: <Profile />,
    id: <CampusId />,
    notifications: <Notifications />,
    search: <CampusSearch />,
    resource: <MaterialDetail id={id} />,
    about: <About />,
  };
  const titles: Record<string, string> = {
    "ffcs-scan": "Scan timetable",
    vendor: "Campus menus",
    "new-listing": "List something",
    "new-trip": "Offer a ride share",
    "new-lost": "Report an item",
    post: "Campus conversations",
    "study-material": "Study resources",
    "study-upload": "Upload resource",
    "study-practice": "Paper practice",
    "study-attempt": "Practice review",
    settings: "Appearance & language",
    profile: "Your profile",
    search: "Search campus",
    faculty: "Faculty directory",
    lost: "Lost & found",
    orders: "My orders",
    cart: "Your cart",
    order: "Your order",
    id: "My campus pass",
    notifications: "Notifications",
    event: "Campus event",
    resource: "Study resources",
    compose: "Start a conversation",
    listing: "Marketplace",
    trip: "Cab share",
    chat: "Conversation",
  };
  return (
    <Page>
      <Stack.Screen
        options={{
          title: t(titles[kind] ?? "Around campus"),
          headerLeft: () => (
            <IconButton
              icon={ArrowLeft}
              label="Back"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
            />
          ),
        }}
      />
      <View
        key={`${kind}:${id}`}
        style={{ maxWidth: 760, width: "100%", alignSelf: "center", gap: 23 }}
      >
        {screens[kind] ?? (
          <Empty
            title="A little off the map."
            body="This page isn’t part of the demo. Use Back to return to campus."
          />
        )}
      </View>
    </Page>
  );
}
