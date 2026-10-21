import { Check, Languages, Palette, ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { languages, Language } from "../i18n";
import { Card, Chips, Row, SearchField, Txt } from "../ui/primitives";
import { useLanguage, usePreferences, useTheme } from "../ui/preferences";
import { themes } from "../ui/theme";
export default function Settings() {
  const { preferences, update, storageError, systemReduceTransparency } =
    usePreferences();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("Appearance");
  return (
    <>
      <Row>
        <Palette color={c.orange} size={26} />
        <View style={{ flex: 1 }}>
          <Txt size={30} weight="heading">
            Make it yours.
          </Txt>
          <Txt color={c.muted}>Your theme. Your language. Your campus.</Txt>
        </View>
      </Row>
      <Chips
        options={["Appearance", "App language"]}
        value={section}
        onChange={setSection}
      />
      {section === "Appearance" && (
        <>
          <Txt size={20} weight="heading">
            Appearance
          </Txt>
          <View style={{ gap: 12 }}>
            {Object.values(themes).map((theme) => {
              const selected = preferences.theme === theme.id;
              return (
                <Pressable
                  key={theme.id}
                  accessibilityRole="radio"
                  accessibilityLabel={theme.name}
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  onPress={() => update({ theme: theme.id })}
                  style={{
                    borderRadius: 18,
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? c.orange : c.line,
                    padding: 16,
                    gap: 12,
                    backgroundColor: c.surface,
                  }}
                >
                  <Row style={{ justifyContent: "space-between" }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Txt size={17} weight="bold" translate={false}>
                        {theme.name}
                      </Txt>
                      <Txt size={12} color={c.muted}>
                        {theme.description}
                      </Txt>
                    </View>
                    {selected && <Check color={c.orange} size={21} />}
                  </Row>
                  <View
                    style={{
                      backgroundColor: theme.colors.canvas,
                      borderRadius: 12,
                      padding: 12,
                      flexDirection: "row",
                      gap: 10,
                      alignItems: "center",
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: theme.colors.surface,
                        borderRadius: 9,
                        padding: 10,
                        gap: 5,
                      }}
                    >
                      <Txt color={theme.colors.ink} size={12}>
                        Your classes
                      </Txt>
                      <View
                        style={{
                          height: 4,
                          width: "65%",
                          backgroundColor: theme.colors.muted,
                          borderRadius: 3,
                        }}
                      />
                    </View>
                    <View
                      style={{
                        width: 46,
                        height: 38,
                        backgroundColor: theme.colors.action,
                        borderRadius: 20,
                        justifyContent: "center",
                        alignItems: "center",
                      }}
                    >
                      <Check color={theme.colors.onAction} size={18} />
                    </View>
                    {theme.swatches.map((color) => (
                      <View
                        key={color}
                        style={{
                          width: 13,
                          height: 13,
                          borderRadius: 8,
                          backgroundColor: color,
                          borderWidth: 1,
                          borderColor: "#88888855",
                        }}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt weight="bold">Reduce transparency</Txt>
                <Txt size={12} color={c.muted}>
                  Use solid navigation surfaces for easier reading.
                </Txt>
              </View>
              <Switch
                accessibilityLabel={t("Reduce transparency")}
                value={
                  preferences.reduceTransparency || systemReduceTransparency
                }
                disabled={systemReduceTransparency}
                onValueChange={(reduceTransparency) =>
                  update({ reduceTransparency })
                }
                trackColor={{ false: c.line, true: c.action }}
                thumbColor={c.surface}
              />
            </Row>
            {systemReduceTransparency && (
              <Txt color={c.muted} size={12}>
                Enabled by your device accessibility settings.
              </Txt>
            )}
          </Card>
        </>
      )}
      {section === "App language" && (
        <>
          <Row>
            <Languages color={c.orange} size={23} />
            <Txt size={20} weight="heading">
              App language
            </Txt>
          </Row>
          <Txt color={c.muted} size={13}>
            Menus, buttons, and app messages change language. Names, posts, and
            campus records stay as written.
          </Txt>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Find a language"
          />
          <Card style={{ gap: 0, padding: 8 }}>
            {Object.entries(languages)
              .filter(([, value]) =>
                `${value.name} ${value.native}`
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map(([key, value]) => (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityLabel={`${value.name} · ${value.native}`}
                  accessibilityState={{
                    checked: preferences.language === key,
                  }}
                  aria-checked={preferences.language === key}
                  onPress={() => update({ language: key as Language })}
                  style={{
                    minHeight: 64,
                    padding: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    borderRadius: 12,
                    backgroundColor:
                      preferences.language === key ? c.peach : "transparent",
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Txt size={17} weight="medium" translate={false}>
                      {value.native}
                    </Txt>
                    <Txt size={12} color={c.muted} translate={false}>
                      {value.name}
                    </Txt>
                  </View>
                  {preferences.language === key && (
                    <Check size={20} color={c.orange} />
                  )}
                </Pressable>
              ))}
            {!Object.values(languages).some((value) =>
              `${value.name} ${value.native}`
                .toLowerCase()
                .includes(query.toLowerCase()),
            ) && (
              <Txt style={{ padding: 16 }} color={c.muted}>
                No matching language.
              </Txt>
            )}
          </Card>
        </>
      )}
      <Row>
        <ShieldCheck size={18} color={storageError ? c.red : c.green} />
        <Txt
          size={12}
          color={storageError ? c.red : c.muted}
          style={{ flex: 1 }}
        >
          {storageError
            ? "Preferences work this session, but could not be saved."
            : "Preferences save automatically on this device."}
        </Txt>
      </Row>
    </>
  );
}
