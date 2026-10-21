/* Browser-only visual studies. No app state, authentication, or backend requests. */
/* global document, window, URL, history */
const paths = {
  brand: '<path d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  study:
    '<path d="M3 4h6a4 4 0 0 1 3 2 4 4 0 0 1 3-2h6v15h-6a4 4 0 0 0-3 2 4 4 0 0 0-3-2H3zM12 6v15"/>',
  food: '<path d="M5 3v7m4-7v7M3 3v5a4 4 0 0 0 8 0V3M7 12v9M20 3c-4 3-4 8 0 9V3Zm0 9v9"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  bag: '<path d="M4 7h16l1 14H3zM8 7V5a4 4 0 0 1 8 0v2"/>',
  car: '<path d="m4 8 2-5h12l2 5M3 8h18v10H3zM5 18v3m14-3v3M6 13h2m8 0h2"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-12 4h2m3 0h2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  campus:
    '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
// Palette studies keep option C's photo, typography, content and interactions identical.
const paletteStudy =
  new URL(window.location.href).searchParams.get("palettes") === "1";
if (paletteStudy) {
  const palettes = [
    {
      id: "ember",
      name: "Ember",
      caption: "Burnt orange / warm ivory / soft black",
      description:
        "Warm ivory keeps the day light. Burnt orange marks selected actions; soft black gives every class and meal a clear voice.",
      colors: ["#b74721", "#faf6ed", "#242322"],
    },
    {
      id: "cove",
      name: "Cove",
      caption: "Warm ivory / deep blue / coral orange",
      description:
        "Deep blue anchors navigation on an ivory canvas. Coral picks out the next class and event dates without taking over the screen.",
      colors: ["#faf7ef", "#173c75", "#ff805e"],
    },
    {
      id: "midnight",
      name: "Midnight",
      caption: "Midnight navy / stone grey / crimson",
      description:
        "Midnight navy surrounds warm stone-grey cards. Crimson gives the selected controls a precise, unmistakable presence.",
      colors: ["#101c32", "#e5e2dd", "#b82042"],
    },
    {
      id: "voltage",
      name: "Voltage",
      caption: "Deep black / neon red / indigo",
      description:
        "Deep black and indigo create the evening palette. Small neon-red controls stay sharp, with readable dark labels and no glowing text.",
      colors: ["#090a10", "#ff4965", "#373585"],
    },
    {
      id: "atlas",
      name: "Atlas",
      caption: "Ivory / gold / deep atlas navy",
      description:
        "Ivory surfaces and atlas-navy navigation, with gold reserved for the next class and event dates. Bright, composed, quietly distinctive.",
      colors: ["#f8f6ee", "#d9b75f", "#102c49"],
    },
  ];
  document.body.classList.add("palette-study");
  const fifth = document.querySelector('[data-direction="d"]').cloneNode(true);
  fifth.dataset.direction = "e";
  fifth.querySelector(".letter").textContent = "E";
  fifth.querySelector(".phone").dataset.theme = "e";
  document.querySelector(".directions").append(fifth);
  const fifthFilter = document.createElement("button");
  fifthFilter.dataset.filter = "e";
  fifthFilter.setAttribute("aria-pressed", "false");
  document.querySelector(".toolbar nav").append(fifthFilter);
  document.title = "VITBuddy · Five campus palettes";
  document.querySelector(".lab").textContent = "COLOR STUDY / 05";
  document.querySelector(".edition").textContent = "YOUR CAMPUS. YOUR COLORS.";
  document.querySelector(".intro .eyebrow").remove();
  document.querySelector(".intro h1").innerHTML =
    "One campus.<br /><span>Five palettes.</span>";
  document.querySelector(".intro-copy p").textContent =
    "Your five palettes, on the same campus dashboard. Check your next class, switch a mess meal, open an event. Pick the colors you want to live with.";
  const back = document.querySelector(".palette-link");
  back.href = "?direction=c";
  back.textContent = "← Original material study";
  document.querySelector(".decision .eyebrow").remove();
  document.querySelector(".decision h2").textContent =
    "Which one feels like your VITBuddy?";
  document.querySelector(".decision p").textContent =
    "Choose A–E above to see a palette on its own, or compare all five. These are interactive previews; your choice will guide the Expo app’s visual system.";
  document.querySelector("footer span").textContent =
    "Sample content · Your chosen VIT Bhopal photograph in every palette.";
  document.querySelectorAll(".direction").forEach((card, index) => {
    const palette = palettes[index],
      letter = card.dataset.direction;
    card.querySelector("h2").textContent = palette.name;
    card.querySelector(".direction-heading p").textContent = palette.caption;
    const phone = card.querySelector(".phone");
    phone.className = "phone fieldwork";
    phone.dataset.palette = palette.id;
    phone
      .querySelector(".dock")
      .setAttribute("aria-label", `${palette.name} preview navigation`);
    card.querySelector(".concept-copy h3").textContent = palette.name;
    card.querySelector(".concept-copy p").textContent = palette.description;
    card.querySelector(".swatches").innerHTML = palette.colors
      .map((color) => `<i style="background:${color}"></i>`)
      .join("");
    document.querySelector(`[data-filter="${letter}"]`).textContent =
      `${letter.toUpperCase()} · ${palette.name}`;
  });
}
// Keyboard actions respond immediately; pointer-opened sheets get a brief transition.
document.addEventListener("keydown", () => {
  document.body.dataset.input = "keyboard";
});
document.addEventListener("pointerdown", () => {
  document.body.dataset.input = "pointer";
});
const heading = () =>
  `<div class="app-head"><div class="logo"><span>${icon("brand")}</span> vitbuddy</div><div class="head-tools"><button class="round" data-detail="search" aria-label="Preview campus search">${icon("search")}</button><button class="round avatar" data-detail="pass" aria-label="Preview student pass">SN</button></div></div>`;
const agendaRow = (time, title, location, detail = "class") =>
  `<div class="agenda-row"><span class="time">${time}</span><div class="event"><h4>${title}</h4><p>${location}</p></div><button class="text-button" data-detail="${detail}" aria-label="Preview ${title}">${icon("arrow")}</button></div>`;
const actions = () =>
  `<div class="utility-links">${[
    ["bag", "Marketplace", "market"],
    ["car", "Cab share", "cab"],
    ["study", "Resources", "resource"],
    ["search", "Faculty", "faculty"],
  ]
    .map(
      ([ico, label, detail]) =>
        `<button data-detail="${detail}">${icon(ico)}<span>${label}</span></button>`,
    )
    .join("")}</div>`;
// Wednesday fixtures from src/data/mess.json (historical Mayuri boys menu).
const meals = {
  breakfast: {
    label: "Breakfast",
    time: "7:30–9:00",
    items: "Onion/veg uthappam · Sambhar · Tomato chutney",
    extra:
      "Mix fruit · Bread, butter & jam · Milk, tea, coffee · Boiled egg · Sprouts",
  },
  lunch: {
    label: "Lunch",
    time: "12:00–14:00",
    items: "Roti · Jeera aloo · White rice",
    extra:
      "Dal marmari · Puliu solambu · Aval · Garlic rasam & pickle · Boondi · Veg raita",
  },
  snacks: {
    label: "Snacks",
    time: "16:30–18:00",
    items: "Samosa · Green & red chutney",
    extra: "Tea · Coffee · Milk",
  },
  dinner: {
    label: "Dinner",
    time: "19:00–21:00",
    items: "Roti · Plain dal · White rice",
    extra: "Kadai chicken/chicken masala · Paneer masala · Basana & pickle",
  },
};
let scenario = "regular";
function messCard(phone) {
  const key = phone.dataset.meal || "lunch",
    meal = meals[key];
  return `<section class="home-mess module" aria-label="Today's mess menu"><div class="module-title"><span>${icon("food")} Today’s mess</span><span class="provider">Mayuri · Boys</span></div>
    <div class="meal-tabs" aria-label="Choose meal">${Object.entries(meals)
      .map(
        ([id, m]) =>
          `<button data-meal="${id}" aria-pressed="${id === key}">${m.label}</button>`,
      )
      .join("")}</div>
    ${scenario === "missing" ? `<div class="menu-empty"><strong>Menu not available yet</strong><p>Check another meal or browse food outlets.</p><button class="text-button" data-page="food">Browse outlets ↗</button></div>` : `<div class="meal-body"><p>${meal.items}</p><div class="row"><span class="meal-time">${meal.time}</span><button class="text-button" data-detail="mess">Full menu ↗</button></div></div>`}
    </section>`;
}
function eventPreview() {
  return `<section class="home-events" aria-label="Upcoming events"><div class="module-title"><span>Upcoming events</span><button class="text-button" data-page="campus">See all ↗</button></div>
    <button class="event-preview" data-detail="hackathon"><span class="event-date"><b>24</b>OCT</span><span class="event-info"><strong>Build something that matters.</strong><span>GDSC · Hackathon · In 3 days</span></span><span class="event-arrow">↗</span></button>
    <button class="event-preview secondary-event" data-detail="event"><span class="event-date"><b>26</b>OCT</span><span class="event-info"><strong>Open mic on campus</strong><span>Music & Dramatics · Central courtyard</span></span><span class="event-arrow">↗</span></button></section>`;
}
function home(phone) {
  return `${heading()}<div class="dashboard-greeting"><div><p>WEDNESDAY, 21 OCTOBER</p><h2>Morning, Shreyash.</h2></div><span class="home-day">Today</span></div>
    <section class="home-classes module" aria-label="Today's classes"><div class="module-title"><span>${icon("calendar")} Your classes</span><button class="text-button" data-page="study">Timetable ↗</button></div>
    ${scenario === "free" ? `<div class="class-empty"><strong>No classes today.</strong><p>Your next class will appear here.</p><button class="text-button" data-page="study">View the week ↗</button></div>` : `<button class="next-class" data-detail="class"><span class="class-time"><b>11:00</b>11:50</span><span class="class-subject"><strong>Database Management</strong><span>AB · 312 &nbsp; / &nbsp; B1</span></span><span class="next-badge">19 min</span></button><div class="following-class"><span><i></i> Then, 14:00 · Operating Systems</span><span>Lab · 06</span></div>`}
    </section>
    ${messCard(phone)}
    <section class="dashboard-metrics" aria-label="Your dashboards"><button class="metric-tile attention" data-detail="attendance"><span class="metric-label">Attendance ${icon("arrow")}</span><strong>72<span>%</span></strong><span class="metric-foot">DBMS · Below 75%</span></button><button class="metric-tile" data-detail="grades"><span class="metric-label">Grade targets ${icon("arrow")}</span><strong>4<span> courses</span></strong><span class="metric-foot">See marks needed ↗</span></button></section>
    ${eventPreview()}<section class="home-services"><div class="module-title"><span>Campus essentials</span></div>${actions()}</section><p class="fixture-note">Demo day · Historical mess reference</p>`;
}
const campus = () =>
  `${heading()}<h2 class="secondary-title">Around campus</h2>${eventPreview()}<div class="section-title">Campus essentials</div>${actions()}<div class="surface" style="margin-top:22px"><span class="tiny muted">COMMUNITY</span><h4>Find your project team.</h4><p>Meet students, share updates and find your people.</p><button class="text-button" data-detail="community">Explore community ↗</button></div>`;
const study = () =>
  `${heading()}<h2 class="secondary-title">Your academics</h2><button class="metric-tile attention" style="width:100%" data-detail="attendance"><span class="metric-label">ATTENDANCE NEEDS ATTENTION ${icon("arrow")}</span><strong>72<span>%</span></strong><span class="metric-foot">DBMS · Attend 3 classes to reach 75%</span></button><div class="row section-title">Wednesday’s timetable <span class="tiny muted">3 CLASSES</span></div>${agendaRow("09:00", "Data Structures & Algorithms", "AB · 204 · A1 · Finished", "dsa")}${agendaRow("11:00", "Database Management", "AB · 312 · B1 · Next")}${agendaRow("14:00", "Operating Systems", "Lab · 06 · D1", "os")}<button class="small-button" style="margin-top:20px;width:100%" data-detail="grades">View grade targets ↗</button><button class="surface" style="margin-top:15px;width:100%;text-align:left" data-detail="resource"><div class="row"><strong>Study resources</strong><span>↗</span></div><p>Notes, past papers & lab manuals</p></button>`;
const food = (phone) =>
  `${heading()}<h2 class="secondary-title">Food & mess</h2>${messCard(phone)}<div class="food-hero"><img src="./assets/noodles.jpg" alt="Illustrative bowl of noodles" /><div class="food-caption"><span class="tiny">YOUR LUNCH BREAK, SORTED</span><h3>A bowl of happiness.</h3><p>Noodle Bar · From ₹80 · Demo menu</p></div></div><button class="small-button" style="width:100%" data-detail="food">Explore the menu &nbsp; ↗</button><div class="row section-title">A little pick-me-up <span class="tiny muted">ON CAMPUS</span></div><button class="food-row" data-detail="coffee"><img src="./assets/coffee.jpg" alt="Illustrative iced coffee" /><span><h4>The Coffee Spot</h4><p>Cold coffee · ₹60 · Demo menu</p></span><span class="arrow">↗</span></button>`;
const details = {
  dsa: [
    "Data Structures & Algorithms",
    "09:00–09:50 · AB · 204 · A1",
    "Dr. Vinod Bhatt · 22 / 26 attended. This class has finished for the sample Wednesday.",
  ],
  os: [
    "Operating Systems",
    "14:00–15:40 · Lab · 06 · D1",
    "Dr. Baseera A · 20 / 24 attended. The last class of this sample Wednesday.",
  ],
  faculty: [
    "Faculty directory",
    "Find a cabin or course faculty",
    "Search the faculty directory by name or department. Historical names and cabins are available in the existing app.",
  ],
  grades: [
    "Grade targets",
    "4 courses this semester",
    "DSA · 43 earned, 40 remaining. DBMS · 38 earned, 40 remaining. Discrete Maths · 48 earned, 40 remaining. Operating Systems · 46 earned, 40 remaining. The full Study dashboard calculates grade targets.",
  ],
  hackathon: [
    "Build something that matters.",
    "24 Oct · GDSC VIT Bhopal · Academic Block Auditorium",
    "24 hours. Teams of 2–4. Beginners welcome. Sample upcoming event from the app’s fixtures.",
  ],
  community: [
    "Your campus community",
    "Updates · Project teams · FFCS notices",
    "Browse student posts, join a conversation or find teammates. The working app includes posting, replies and saved posts.",
  ],
  search: [
    "Everything, closer.",
    "Search will bring together faculty cabins, notes, campus events, shops and student listings.",
    "This visual study demonstrates the search entry point. The working app already contains campus search.",
  ],
  pass: [
    "Your campus identity.",
    "Shreyash · 22BCE10045 · Computer Science",
    "This is a visual pass preview. A verified, rotating campus credential belongs to the authenticated app.",
  ],
  attendance: [
    "DBMS needs your attention.",
    "Database Management · 72% · 18 / 25 classes",
    "Attend the next 3 classes to reach 75% (21 / 28). DSA: 85%, Discrete Maths: 86%, Operating Systems: 83%. Sample counts from the app’s course fixtures.",
  ],
  class: [
    "Database Management Systems",
    "11:00–11:50 · AB · 312 · B1 slot",
    "Dr. Manisha Jain · Attendance 72%. The next class is Operating Systems at 14:00 in Lab · 06. Sample Wednesday timetable.",
  ],
  market: [
    "A second life.",
    "Books, bikes and things worth passing on.",
    "The marketplace keeps photos prominent, prices readable and seller actions within thumb’s reach.",
  ],
  cab: [
    "Going the same way?",
    "Campus → Bhopal Airport",
    "Cab-share cards show departure time, seats and a clear join action. Dates and availability in this study are illustrative.",
  ],
  event: [
    "Offline. On stage.",
    "26 Oct · Music & Dramatics Club · Central courtyard",
    "A music-club event detail would hold the venue, description, RSVP and saved state. This concept uses sample event content.",
  ],
  food: [
    "Noodle Bar",
    "Veg noodles · ₹80 · Paneer bowl · ₹120",
    "The existing food flow includes menu availability, cart and local checkout simulation. This study previews its material and typography.",
  ],
  coffee: [
    "Your usual, perhaps?",
    "Cold coffee · ₹60",
    "One clean menu, a clear quantity selector and a checkout button anchored above the bottom safe area. No purchase is made here.",
  ],
  mess: [
    "Lunch, without the guesswork.",
    "12:00–14:00 · Sample menu",
    "Dal tadka · Steamed rice · Chapati · Mixed vegetables. The full app has caterer selection and historical weekly menus.",
  ],
  resource: [
    "A better starting point.",
    "Notes, past papers & lab manuals",
    "Clear course names, semester filters and legible preview sheets keep the Study screen useful even with the richer visual material.",
  ],
};
function render(phone, page = "home") {
  phone.dataset.page = page;
  phone.querySelector(".screen-content").innerHTML =
    page === "home"
      ? home(phone)
      : page === "study"
        ? study()
        : page === "campus"
          ? campus()
          : food(phone);
  phone.querySelector(".screen-content").scrollTop = 0;
  phone.querySelector(".dock").innerHTML = [
    ["home", "Today"],
    ["campus", "Campus"],
    ["study", "Study"],
    ["food", "Food"],
  ]
    .map(
      ([id, label]) =>
        `<button data-page="${id}" class="${id === page ? "active" : ""}" aria-current="${id === page ? "page" : "false"}">${icon(id)}${label}</button>`,
    )
    .join("");
}
let closeSheet = null;
function showDetail(phone, kind, trigger) {
  if (closeSheet) closeSheet();
  const selectedMeal = meals[phone.dataset.meal || "lunch"];
  const [title, subtitle, description] =
    kind === "mess"
      ? [
          selectedMeal.label + " at Mayuri",
          selectedMeal.time + " · Wednesday · Historical menu",
          selectedMeal.items + " · " + selectedMeal.extra,
        ]
      : details[kind] || details.class;
  const overlay = document.createElement("div");
  overlay.className = "sheet-backdrop";
  overlay.innerHTML = `<section class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><div class="row"><span class="tiny muted">VITBUDDY / DESIGN PREVIEW</span><button class="close" aria-label="Close preview">${icon("close")}</button></div><h3>${title}</h3><p><b>${subtitle}</b></p>${kind === "pass" ? '<div class="pass-preview">VISUAL PREVIEW ONLY<br /><br />NO SCANNABLE CREDENTIAL</div>' : ""}<p class="muted">${description}</p><button class="small-button done">Back to exploring</button></section>`;
  const disabledSiblings = [];
  for (
    let node = phone;
    node.parentElement && node.parentElement !== document.documentElement;
    node = node.parentElement
  ) {
    for (const sibling of node.parentElement.children) {
      if (sibling !== node && !sibling.inert) {
        sibling.inert = true;
        disabledSiblings.push(sibling);
      }
    }
  }
  for (const child of phone.children) {
    if (!child.inert) {
      child.inert = true;
      disabledSiblings.push(child);
    }
  }
  phone.append(overlay);
  const close = () => {
    overlay.remove();
    disabledSiblings.forEach((el) => {
      el.inert = false;
    });
    document.removeEventListener("keydown", keyHandler);
    closeSheet = null;
    trigger.focus();
  };
  const keyHandler = (event) => {
    if (event.key === "Escape") close();
    if (event.key === "Tab") {
      const first = overlay.querySelector(".close"),
        last = overlay.querySelector(".done");
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  overlay.querySelector(".close").onclick = close;
  overlay.querySelector(".done").onclick = close;
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", keyHandler);
  closeSheet = close;
  overlay.querySelector(".close").focus({ preventScroll: true });
}
document.querySelectorAll(".phone").forEach((phone) => {
  phone.dataset.meal = "lunch";
  render(phone);
  phone.addEventListener("click", (event) => {
    const meal = event.target.closest("button[data-meal]");
    if (meal) {
      phone.dataset.meal = meal.dataset.meal;
      phone.querySelector(".home-mess").outerHTML = messCard(phone);
      phone
        .querySelector(`[data-meal="${meal.dataset.meal}"]`)
        .focus({ preventScroll: true });
      return;
    }
    const page = event.target.closest("button[data-page]");
    if (page && page !== phone) {
      render(phone, page.dataset.page);
      return;
    }
    const detail = event.target.closest("[data-detail]");
    if (detail) showDetail(phone, detail.dataset.detail, detail);
  });
});
function filter(value) {
  const directions = [...document.querySelectorAll(".direction")].map(
    (card) => card.dataset.direction,
  );
  const selected = directions.includes(value) ? value : "all";
  document
    .querySelector(".directions")
    .classList.toggle("solo", selected !== "all");
  document.querySelectorAll(".direction").forEach((el) => {
    el.hidden = selected !== "all" && el.dataset.direction !== selected;
  });
  document
    .querySelectorAll("[data-filter]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.filter === selected),
      ),
    );
  const url = new URL(window.location.href);
  if (selected === "all") url.searchParams.delete("direction");
  else url.searchParams.set("direction", selected);
  history.replaceState(null, "", url);
}
document
  .querySelectorAll("[data-filter]")
  .forEach((button) =>
    button.addEventListener("click", () => filter(button.dataset.filter)),
  );
document
  .querySelector("#reduce-glass")
  .addEventListener("change", (event) =>
    document.body.classList.toggle("reduced-glass", event.target.checked),
  );
filter(new URL(window.location.href).searchParams.get("direction"));

document.querySelectorAll("[data-scenario]").forEach((button) =>
  button.addEventListener("click", () => {
    scenario = button.dataset.scenario;
    document
      .querySelectorAll("[data-scenario]")
      .forEach((item) =>
        item.setAttribute("aria-pressed", String(item === button)),
      );
    document
      .querySelectorAll(".phone")
      .forEach((phone) => render(phone, "home"));
  }),
);
