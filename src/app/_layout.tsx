import { QueryProvider } from "@/components/common/QueryProvider";
import { IdentityProvider } from "@/hooks/useIdentity";
import { THEME } from "@/lib/theme";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { Stack } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from "react-native-safe-area-context";
import "../global.css";

export default function RootLayout() {
  useEffect(() => {
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: THEME.background }}
    >
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <QueryProvider>
          <IdentityProvider>
            <BottomSheetModalProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: THEME.background },
                }}
              >
                <Stack.Screen name="(tabs)" />
                <Stack.Screen
                  name="room/[id]"
                  options={{ gestureEnabled: false }}
                />
              </Stack>
            </BottomSheetModalProvider>
          </IdentityProvider>
        </QueryProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
